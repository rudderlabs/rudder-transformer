import sha256 from 'sha256';
import lodash from 'lodash';
import jsonSize from 'json-size';
import {
  defaultRequestConfig,
  getSuccessRespEvents,
  removeUndefinedAndNullAndEmptyValues,
} from '../../util';
import { JSON_MIME_TYPE } from '../../util/constant';
import { getAuthHeaderForRequest, getOAuthFields } from '../twitter_ads/util';
import type { ProcessorTransformationOutput, RouterTransformationResponse } from '../../../types';
import { MAX_PAYLOAD_SIZE_IN_BYTES, BASE_URL, MAX_OPERATIONS } from './config';
import { getNormalizedUserDetails, isNormalizationEnabled } from './normalization';
import type {
  OperationObject,
  TransformedEvent,
  XAudienceDestination,
  XAudienceDestinationConfig,
  XAudienceFields,
  XAudienceMetadata,
  XAudienceOperation,
  XAudienceUser,
} from './types';

const HASH_FIELDS = ['email', 'phone_number', 'handle', 'device_id', 'twitter_id'];
const NON_HASH_FIELDS = ['partner_user_id'];

export const getDestinationConfig = (
  destination: XAudienceDestination,
): XAudienceDestinationConfig =>
  destination.Config || (destination.config as XAudienceDestinationConfig);

// Docs: https://developer.x.com/en/docs/x-ads-api/audiences/api-reference/custom-audience-user
export const buildResponseWithJSON = (
  payload: XAudienceOperation[],
  config: XAudienceDestinationConfig,
  metadata: Pick<XAudienceMetadata, 'secret'>,
): ProcessorTransformationOutput => {
  const accountId = Object.values(JSON.parse(config.accountId) as Record<string, string>)[0];
  const response: ProcessorTransformationOutput = defaultRequestConfig();
  response.endpoint = BASE_URL.replace(':account_id', accountId).replace(
    ':audience_id',
    config.audienceId,
  );
  // required to be in accordance with oauth package
  const request = { url: response.endpoint, method: response.method, body: response.body?.JSON };
  response.body = { ...response.body, JSON_ARRAY: { batch: JSON.stringify(payload) } };

  const oAuthObject = getOAuthFields({ secret: metadata.secret }, 'X Audience');
  response.headers = {
    Authorization: getAuthHeaderForRequest(request, oAuthObject).Authorization,
    'Content-Type': JSON_MIME_TYPE,
  };
  return response;
};

const groupResponsesUsingOperationAndTime = (
  events: TransformedEvent[],
): Record<string, TransformedEvent[]> =>
  lodash.groupBy(events, ({ message }) => [
    message.operation_type,
    message.params.effective_at,
    message.params.expires_at,
  ]);

/**
 * Packs operations into requests, bounded by MAX_OPERATIONS and MAX_PAYLOAD_SIZE_IN_BYTES.
 */
const getFinalResponseList = (
  operationObjectList: OperationObject[],
  destination: XAudienceDestination,
): RouterTransformationResponse[] => {
  const config = getDestinationConfig(destination);
  const responses: RouterTransformationResponse[] = [];
  let currentOperations: XAudienceOperation[] = [];
  let currentMetadata: XAudienceMetadata[] = [];

  const flush = () => {
    responses.push(
      getSuccessRespEvents(
        buildResponseWithJSON(currentOperations, config, currentMetadata[0]),
        currentMetadata,
        destination,
        true,
      ),
    );
  };

  operationObjectList.forEach(({ payload, metadataList }) => {
    if (
      currentOperations.length > 0 &&
      (currentOperations.length >= MAX_OPERATIONS ||
        jsonSize([...currentOperations, payload]) > MAX_PAYLOAD_SIZE_IN_BYTES)
    ) {
      flush();
      currentOperations = [payload];
      currentMetadata = [...metadataList];
    } else {
      currentOperations.push(payload);
      currentMetadata.push(...metadataList);
    }
  });
  flush();
  return responses;
};

/**
 * Merges the users of each group into operations, bounded by MAX_PAYLOAD_SIZE_IN_BYTES.
 */
const getOperationObjectList = (
  eventGroups: Record<string, TransformedEvent[]>,
): OperationObject[] =>
  Object.values(eventGroups).flatMap((events) => {
    const { message: firstMessage } = events[0];
    const operations: OperationObject[] = [];
    let currentUsers: XAudienceUser[] = [];
    let currentMetadata: XAudienceMetadata[] = [];

    const flush = () => {
      operations.push({
        payload: {
          operation_type: firstMessage.operation_type,
          params: removeUndefinedAndNullAndEmptyValues({
            effective_at: firstMessage.params.effective_at,
            expires_at: firstMessage.params.expires_at,
            users: currentUsers,
          }) as XAudienceOperation['params'],
        },
        metadataList: currentMetadata,
      });
    };

    events.forEach(({ message, metadata }) => {
      const { users } = message.params;
      if (
        currentUsers.length === 0 ||
        jsonSize([...currentUsers, ...users]) < MAX_PAYLOAD_SIZE_IN_BYTES
      ) {
        currentUsers.push(...users);
        currentMetadata.push(metadata);
      } else {
        flush();
        currentUsers = [...users];
        currentMetadata = [metadata];
      }
    });
    flush();
    return operations;
  });

export const batchEvents = (
  events: TransformedEvent[],
  destination: XAudienceDestination,
): RouterTransformationResponse[] =>
  getFinalResponseList(
    getOperationObjectList(groupResponsesUsingOperationAndTime(events)),
    destination,
  );

export const getUserDetails = (
  fields: XAudienceFields,
  { enableHash }: XAudienceDestinationConfig,
  { workspaceId, destinationId }: { workspaceId: string; destinationId: string },
): XAudienceUser => {
  if (isNormalizationEnabled(workspaceId)) {
    return getNormalizedUserDetails(fields, enableHash, { workspaceId, destinationId });
  }

  const user: XAudienceUser = {};
  HASH_FIELDS.forEach((field) => {
    if (fields[field]) {
      const values = fields[field].split(',');
      user[field] = enableHash ? values.map((value) => sha256(value)) : values;
    }
  });
  NON_HASH_FIELDS.forEach((field) => {
    if (fields[field]) {
      user[field] = fields[field].split(',');
    }
  });
  return user;
};
