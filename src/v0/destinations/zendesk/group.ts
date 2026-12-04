import { InstrumentationError, NetworkInstrumentationError } from '@rudderstack/integrations-lib';
import get from 'get-value';
import logger from '../../../logger';
import { constructPayload, setValueForUntrustedPath } from '../../util';
import { MAPPINGS, ORGANIZATION_FIELDS } from './constants';
import { ensureFields } from './lookup';
import { ZendeskTransportError } from './transportError';
import {
  createUser,
  fieldsOf,
  findMembership,
  findUser,
  InvalidZendeskPageError,
  isPermanentZendeskError,
  makeDeliveryRequest,
  recordOf,
  requireUserId,
  type ZendeskClient,
} from './utils';
import type { ZendeskInput, ZendeskMessage } from './types';

export const group = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
) => {
  if (!config.sendGroupCallsWithoutUserId) requireUserId(message);
  if (!message.traits) throw new InstrumentationError('Organisation Traits are missing. Aborting.');
  const organizationTraits = fieldsOf(message.traits);
  const acceptedFields = await ensureFields(client, ORGANIZATION_FIELDS, organizationTraits);
  const payload = recordOf(constructPayload(message, MAPPINGS.group));
  const organization = recordOf(payload.organization);
  payload.organization = organization;
  if (organization.external_id) {
    setValueForUntrustedPath(
      payload,
      'organization.organization_fields.id',
      organization.external_id,
    );
  }
  acceptedFields.forEach((field) => {
    setValueForUntrustedPath(
      payload,
      `organization.organization_fields.${field}`,
      organizationTraits[field],
    );
  });
  const path = 'organizations/create_or_update.json';
  if (config.sendGroupCallsWithoutUserId && !message.userId) {
    return makeDeliveryRequest(client, path, payload);
  }
  const traits = fieldsOf(get(message, 'context.traits'));
  const result = await client.request('post', path, payload).catch((error: unknown) => {
    if (isPermanentZendeskError(error)) return undefined;
    throw error;
  });
  const organizationId = recordOf(recordOf(result).organization).id;
  if (!organizationId) {
    throw new NetworkInstrumentationError(
      `Couldn't create user membership for user having external id ${message.userId} as Organization ${organizationTraits.name} wasn't created`,
    );
  }
  const foundUser = await findUser(client, traits.email || traits.primaryEmail).catch(
    (error: unknown) => {
      if (isPermanentZendeskError(error) || error instanceof ZendeskTransportError)
        return undefined;
      throw error;
    },
  );
  let user = foundUser;
  if (!user?.id) {
    if (!traits.name || !traits.email) throw new InstrumentationError('User not found');
    user = await createUser(client, message, config, traits);
  }
  let membership;
  try {
    membership = await findMembership(client, user.id, organizationId);
  } catch (error) {
    if (
      !isPermanentZendeskError(error) &&
      !(error instanceof InvalidZendeskPageError) &&
      !(error instanceof ZendeskTransportError)
    )
      throw error;
    logger.warn('Zendesk membership lookup failed; delivering membership', {
      destinationId: client.destinationId,
      userId: user.id,
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  if (membership) return { alreadyDelivered: true } satisfies { alreadyDelivered: true };
  return makeDeliveryRequest(client, 'organization_memberships.json', {
    organization_membership: { user_id: user.id, organization_id: organizationId },
  });
};
