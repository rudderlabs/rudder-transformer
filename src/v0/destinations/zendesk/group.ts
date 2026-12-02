import { InstrumentationError, NetworkError } from '@rudderstack/integrations-lib';
import { constructPayload, setValueForUntrustedPath } from '../../util';
import { MAPPINGS, ORGANIZATION_FIELDS } from './constants';
import { ensureFields } from './lookup';
import {
  createUser,
  findMembership,
  findUser,
  makeDeliveryRequest,
  requireUserId,
  type ZendeskClient,
} from './utils';
import type { ZendeskInput, ZendeskMessage } from './types';

export const group = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
) => {
  if (!message.traits) throw new InstrumentationError('Organisation Traits are missing. Aborting.');
  if (!config.sendGroupCallsWithoutUserId) requireUserId(message);
  const acceptedFields = await ensureFields(client, ORGANIZATION_FIELDS, message.traits);
  const payload = constructPayload(message, MAPPINGS.group) as Record<string, any>;
  payload.organization ??= {};
  if (payload.organization.external_id) {
    setValueForUntrustedPath(
      payload,
      'organization.organization_fields.id',
      payload.organization.external_id,
    );
  }
  acceptedFields.forEach((field) => {
    setValueForUntrustedPath(
      payload,
      `organization.organization_fields.${field}`,
      message.traits?.[field],
    );
  });
  const path = 'organizations/create_or_update.json';
  if (config.sendGroupCallsWithoutUserId && !message.userId) {
    return makeDeliveryRequest(client, path, payload);
  }
  // A groupId supplies a stable external_id for replay-safe upserts. Without it,
  // retain the legacy create_or_update request and propagate Zendesk's response.
  const traits = message.context?.traits || {};
  const [result, foundUser] = await Promise.all([
    client.request('post', path, payload),
    findUser(client, traits.email || traits.primaryEmail),
  ]);
  const organizationId = result?.organization?.id;
  if (!organizationId) throw new NetworkError('Zendesk did not return an organization ID', 500);
  let user = foundUser;
  if (!user?.id) {
    if (!traits.name || !traits.email) throw new InstrumentationError('User not found');
    user = await createUser(client, message, config, traits);
  }
  if (await findMembership(client, user.id, organizationId))
    return { alreadyDelivered: true as const };
  return makeDeliveryRequest(client, 'organization_memberships.json', {
    organization_membership: { user_id: user.id, organization_id: organizationId },
  });
};
