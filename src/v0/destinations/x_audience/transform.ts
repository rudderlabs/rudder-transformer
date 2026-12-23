import {
  ConfigurationError,
  InstrumentationError,
  removeUndefinedAndNullAndEmptyValues,
} from '@rudderstack/integrations-lib';
import type { RouterTransformationResponse } from '../../../types';
import { handleRtTfSingleEventError } from '../../util';
import { batchEvents, buildResponseWithJSON, getDestinationConfig, getUserDetails } from './utils';
import type { TransformedEvent, XAudienceEvent, XAudienceOperation } from './types';

const processRecordEvent = ({
  message,
  destination,
  metadata,
}: XAudienceEvent): XAudienceOperation => {
  const { fields, action, type } = message;
  // The event is not schema-validated, so other types can still reach here
  if ((type as string) !== 'record') {
    throw new InstrumentationError(`[X AUDIENCE]: ${type} is not supported`);
  }
  const config = getDestinationConfig(destination);
  if (!config.accountId) {
    throw new ConfigurationError('[X AUDIENCE]: Account Id not found');
  }
  if (!config.audienceId) {
    throw new ConfigurationError('[X AUDIENCE]: Audience Id not found');
  }
  const users = [
    getUserDetails(fields, config, {
      workspaceId: metadata.workspaceId ?? destination.WorkspaceID,
      destinationId: destination.ID,
    }),
  ];

  return {
    operation_type: action !== 'delete' ? 'Update' : 'Delete',
    params: removeUndefinedAndNullAndEmptyValues({
      effective_at: fields.effective_at,
      expires_at: fields.expires_at,
      users,
    }) as XAudienceOperation['params'],
  };
};

const process = (event: XAudienceEvent) =>
  buildResponseWithJSON(
    [processRecordEvent(event)],
    getDestinationConfig(event.destination),
    event.metadata,
  );

const processRouterDest = async (
  inputs: XAudienceEvent[],
  reqMetadata: unknown,
): Promise<RouterTransformationResponse[]> => {
  const { destination } = inputs[0];
  const transformedEvents: TransformedEvent[] = [];
  const errorResponses: RouterTransformationResponse[] = [];

  inputs.forEach((event) => {
    try {
      transformedEvents.push(
        event.message.statusCode
          ? (event as unknown as TransformedEvent) // already transformed by the processor
          : { message: processRecordEvent(event), metadata: event.metadata, destination },
      );
    } catch (error) {
      errorResponses.push(handleRtTfSingleEventError(event, error, reqMetadata));
    }
  });

  const batchedResponses =
    transformedEvents.length > 0 ? batchEvents(transformedEvents, destination) : [];
  return [...batchedResponses, ...errorResponses];
};

export { process, processRouterDest };
