import { NetworkError } from '@rudderstack/integrations-lib';
import logger from '../../../logger';
import { constructPayload, getFieldValueFromMessage, setValueForUntrustedPath } from '../../util';
import { MAPPINGS, USER_FIELDS } from './constants';
import { ensureFields } from './lookup';
import { findUser, isPermanentZendeskError, requireUserId, type ZendeskClient } from './utils';
import type { ZendeskInput, ZendeskMessage } from './types';

export const identify = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
): Promise<{ alreadyDelivered: true }> => {
  requireUserId(message);
  const traits = getFieldValueFromMessage(message, 'traits') || {};
  const acceptedFields = await ensureFields(client, USER_FIELDS, traits);
  const payload = constructPayload(traits, MAPPINGS.identify) as Record<string, any>;
  payload.user ??= {};
  const externalId = traits.userId || traits.id || message.userId;
  payload.user.external_id = externalId;
  setValueForUntrustedPath(payload, 'user.user_fields.id', externalId);
  acceptedFields.forEach((field) => {
    setValueForUntrustedPath(payload, `user.user_fields.${field}`, traits[field]);
  });
  if (config.createUsersAsVerified) payload.user.verified = true;
  let response;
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
  const userId = response?.user?.id;
  if (!userId) {
    logger.warn('Zendesk user upsert returned no user ID; skipping identity update', {
      destinationId: client.destinationId,
    });
  }

  if (userId && config.searchByExternalId && traits.email) {
    let identities;
    try {
      identities = await client.request('get', `users/${userId}/identities`);
    } catch (error) {
      logger.warn('Zendesk identity lookup failed; skipping email update', {
        destinationId: client.destinationId,
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    const entries = Array.isArray(identities?.identities) ? identities.identities : [];
    const duplicate = entries.find(
      (identity: any) =>
        identity.type === 'email' && identity.value === traits.email && !identity.primary,
    );
    const primary = entries.find(
      (identity: any) =>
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

  if (config.removeUsersFromOrganization && traits.company?.remove && traits.company.id) {
    const email = traits.email || traits.primaryEmail;
    if (email) {
      try {
        const foundUser = await findUser(client, email);
        if (foundUser?.id) {
          const memberships = await client.request(
            'get',
            `users/${foundUser.id}/organization_memberships.json`,
          );
          const first = memberships?.organization_memberships?.[0];
          if (first?.organization_id === traits.company.id) {
            await client.request(
              'delete',
              `users/${foundUser.id}/organization_memberships/${first.id}.json`,
            );
          }
        }
      } catch (error) {
        logger.warn('Zendesk organization membership removal failed; continuing identify', {
          destinationId: client.destinationId,
          userId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  return { alreadyDelivered: true };
};
