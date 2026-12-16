import { NetworkError } from '@rudderstack/integrations-lib';
import logger from '../../../logger';
import { constructPayload, getFieldValueFromMessage, setValueForUntrustedPath } from '../../util';
import { MAPPINGS, USER_FIELDS } from './constants';
import { ensureFields } from './lookup';
import {
  fieldsOf,
  findUser,
  isPermanentZendeskError,
  isRefreshTokenError,
  isRecord,
  recordOf,
  requireUserId,
  userOf,
  type ZendeskClient,
} from './utils';
import type { ZendeskIdentity, ZendeskInput, ZendeskMessage, ZendeskRecord } from './types';

const removeOrganizationMembership = async (
  client: ZendeskClient,
  traits: ZendeskRecord,
  config: ZendeskInput['destination']['Config'],
  userId: unknown,
): Promise<void> => {
  const company = isRecord(traits.company) ? traits.company : undefined;
  if (!config.removeUsersFromOrganization || !company?.remove || !company.id) return;
  const email = traits.email || traits.primaryEmail;
  if (!email) return;
  try {
    const foundUser = await findUser(client, email);
    if (foundUser?.id) {
      const memberships = recordOf(
        await client.request('get', `users/${foundUser.id}/organization_memberships.json`),
      );
      const first = Array.isArray(memberships.organization_memberships)
        ? memberships.organization_memberships[0]
        : undefined;
      if (isRecord(first) && first.organization_id === company.id) {
        await client.request(
          'delete',
          `users/${foundUser.id}/organization_memberships/${first.id}.json`,
        );
      }
    }
  } catch (error) {
    if (isRefreshTokenError(error)) throw error;
    logger.warn('Zendesk organization membership removal failed; continuing identify', {
      destinationId: client.destinationId,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const identify = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
): Promise<{ alreadyDelivered: true }> => {
  requireUserId(message);
  const traits = fieldsOf(getFieldValueFromMessage(message, 'traits'));
  const acceptedFields = await ensureFields(client, USER_FIELDS, traits);
  const payload = recordOf(constructPayload(traits, MAPPINGS.identify));
  const user = recordOf(payload.user);
  payload.user = user;
  const externalId = traits.userId || traits.id || message.userId;
  user.external_id = externalId;
  setValueForUntrustedPath(payload, 'user.user_fields.id', externalId);
  acceptedFields.forEach((field) => {
    setValueForUntrustedPath(payload, `user.user_fields.${field}`, traits[field]);
  });
  if (config.createUsersAsVerified) user.verified = true;
  let response: unknown;
  try {
    response = await client.request('post', 'users/create_or_update.json', payload);
  } catch (error) {
    if (!isPermanentZendeskError(error)) throw error;
    throw new NetworkError(
      '[Zendesk]: unable to create or update user',
      error.status,
      {},
      error.destinationResponse,
    );
  }
  const returnedUser = userOf(response);
  const userId = returnedUser?.id;
  if (!userId) {
    logger.warn('Zendesk user upsert returned no user ID; skipping identity update', {
      destinationId: client.destinationId,
    });
  }

  const sentEmail = typeof traits.email === 'string' ? traits.email.trim().toLowerCase() : '';
  const returnedEmail =
    typeof returnedUser?.email === 'string' ? returnedUser.email.trim().toLowerCase() : '';
  if (
    userId &&
    config.searchByExternalId &&
    traits.email &&
    !(sentEmail && returnedEmail && sentEmail === returnedEmail)
  ) {
    let identities: unknown;
    try {
      identities = await client.request('get', `users/${userId}/identities`);
    } catch (error) {
      if (isRefreshTokenError(error)) throw error;
      logger.warn('Zendesk identity lookup failed; skipping email update', {
        destinationId: client.destinationId,
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    const rawEntries = recordOf(identities).identities;
    const entries: ZendeskIdentity[] = Array.isArray(rawEntries) ? rawEntries.filter(isRecord) : [];
    const duplicate = entries.find(
      (identity) =>
        identity.type === 'email' && identity.value === traits.email && !identity.primary,
    );
    const primary = entries.find(
      (identity) =>
        identity.type === 'email' && identity.value !== traits.email && identity.primary,
    );
    if (duplicate?.id) {
      try {
        await client.request('delete', `users/${userId}/identities/${duplicate.id}`);
      } catch (error) {
        if (!isPermanentZendeskError(error)) throw error;
        throw new NetworkError(
          '[Zendesk]: unable to remove email from user',
          error.status,
          {},
          error.destinationResponse,
        );
      }
    }
    if (primary?.id) {
      try {
        await client.request('put', `users/${userId}/identities/${primary.id}`, {
          identity: {
            type: 'email',
            value: String(traits.email),
            verified: !!config.createUsersAsVerified,
          },
        });
      } catch (error) {
        if (!isPermanentZendeskError(error)) throw error;
        throw new NetworkError(
          '[Zendesk]: unable to update primary email of the user',
          error.status,
          {},
          error.destinationResponse,
        );
      }
    }
  }

  await removeOrganizationMembership(client, traits, config, userId);
  return { alreadyDelivered: true };
};
