import logger from '../../../logger';
import { statusClassOf } from '../../../services/destination/destinationIntegration/delivery';
import { isHttpStatusThrottled } from '../../util';
import Cache from '../../util/cache';
import { FIELD_DEFAULTS, ORGANIZATION_FIELDS, USER_FIELDS } from './constants';
import { InvalidZendeskPageError, paginate, type ZendeskClient } from './utils';

const CUSTOM_FIELD_KEY = /^(?!\d+$)\w+$/;
const RESERVED_FIELD_KEYS = new Set(['id', 'name', 'tags', 'details', 'role', 'notes']);
export const fieldKeysCache = new Cache('ZENDESK_FIELD_KEYS', 3600);

const fetchFieldKeys = async (
  client: ZendeskClient,
  type: typeof USER_FIELDS | typeof ORGANIZATION_FIELDS,
): Promise<Set<string> | undefined> => {
  try {
    const fields = await paginate(client, `${type}.json`, type);
    if (!fields.every((field) => typeof field?.key === 'string')) {
      throw new InvalidZendeskPageError('Malformed Zendesk field-list response', 500);
    }
    return new Set([...FIELD_DEFAULTS[type], ...fields.map((field) => field.key)]);
  } catch (error) {
    if (!(error instanceof InvalidZendeskPageError)) throw error;
    logger.warn('Zendesk field list is malformed; continuing without a cache entry', {
      destinationId: client.destinationId,
      type,
      error: error.message,
    });
    return undefined;
  }
};

export const ensureFields = async (
  client: ZendeskClient,
  type: typeof USER_FIELDS | typeof ORGANIZATION_FIELDS,
  traits: Record<string, any>,
): Promise<Set<string>> => {
  const key = JSON.stringify([client.destinationId, client.subdomain, client.accountId, type]);
  const keys: Set<string> | undefined = await fieldKeysCache.get(key, () =>
    fetchFieldKeys(client, type),
  );
  const accepted = new Set<string>();
  for (const field of Object.keys(traits)) {
    const eligible =
      typeof traits[field] !== 'object' &&
      !FIELD_DEFAULTS[type].includes(field) &&
      CUSTOM_FIELD_KEY.test(field) &&
      !RESERVED_FIELD_KEYS.has(field);
    if (eligible) {
      let rejected = false;
      if (keys && !keys.has(field)) {
        const singular = type.slice(0, -1);
        const body = { [singular]: { title: field, active: true, key: field, description: field } };
        try {
          // eslint-disable-next-line no-await-in-loop -- write through before the next field
          await client.request('post', `${type}.json`, body);
          keys.add(field);
          fieldKeysCache.set(key, keys);
        } catch (error) {
          const { status, destinationResponse } = error as {
            status?: number;
            destinationResponse?: { errors?: { field?: string; description?: string }[] };
          };
          const duplicate =
            Array.isArray(destinationResponse?.errors) &&
            destinationResponse.errors.some(
              (item) =>
                item.field === 'key' &&
                item.description?.toLowerCase().includes('already been taken'),
            );
          if (status === 422 && duplicate) {
            keys.add(field);
            fieldKeysCache.set(key, keys);
          } else if (
            status &&
            statusClassOf(status) === '4xx' &&
            status !== 401 &&
            status !== 408 &&
            !isHttpStatusThrottled(status)
          ) {
            logger.warn('Zendesk custom field creation failed; skipping field', {
              type,
              field,
              status,
            });
            rejected = true;
          } else {
            throw error;
          }
        }
      }
      if (!rejected) accepted.add(field);
    }
  }
  return accepted;
};
