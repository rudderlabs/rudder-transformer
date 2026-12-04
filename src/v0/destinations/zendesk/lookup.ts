import { NetworkError } from '@rudderstack/integrations-lib';
import logger from '../../../logger';
import Cache from '../../util/cache';
import { FIELD_DEFAULTS, ORGANIZATION_FIELDS, USER_FIELDS } from './constants';
import {
  InvalidZendeskPageError,
  isPermanentZendeskError,
  isRecord,
  paginate,
  recordOf,
  type ZendeskClient,
} from './utils';
import type { ZendeskRecord } from './types';

const CUSTOM_FIELD_KEY = /^(?!\d+$)\w+$/;
export const fieldKeysCache = new Cache('ZENDESK_FIELD_KEYS', 3600);

const fetchFieldKeys = async (
  client: ZendeskClient,
  type: typeof USER_FIELDS | typeof ORGANIZATION_FIELDS,
): Promise<Set<string> | undefined> => {
  try {
    const fields = await paginate(client, `${type}.json`, type);
    return new Set([
      ...FIELD_DEFAULTS[type],
      ...fields
        .filter(isRecord)
        .map((field) => field.key)
        .filter((field): field is string => typeof field === 'string'),
    ]);
  } catch (error) {
    if (!(error instanceof InvalidZendeskPageError) && !isPermanentZendeskError(error)) throw error;
    logger.warn('Zendesk field list unavailable; continuing without a cache entry', {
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
  traits: ZendeskRecord,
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
      CUSTOM_FIELD_KEY.test(field);
    if (eligible) {
      if (keys && !keys.has(field)) {
        const singular = type.slice(0, -1);
        const body = { [singular]: { title: field, active: true, key: field, description: field } };
        try {
          // eslint-disable-next-line no-await-in-loop -- write through before the next field
          await client.request('post', `${type}.json`, body);
          keys.add(field);
          fieldKeysCache.set(key, keys);
        } catch (error) {
          const status = error instanceof NetworkError ? error.status : undefined;
          const destinationResponse =
            error instanceof NetworkError ? recordOf(error.destinationResponse) : {};
          const duplicate =
            Array.isArray(destinationResponse?.errors) &&
            destinationResponse.errors.some((item: unknown) => {
              if (!isRecord(item)) return false;
              return (
                item.field === 'key' &&
                typeof item.description === 'string' &&
                item.description.toLowerCase().includes('already been taken')
              );
            });
          if (status === 422 && duplicate) {
            keys.add(field);
            fieldKeysCache.set(key, keys);
          } else if (isPermanentZendeskError(error)) {
            logger.warn('Zendesk custom field creation failed; continuing with field value', {
              type,
              field,
              status,
            });
          } else {
            throw error;
          }
        }
      }
      accepted.add(field);
    }
  }
  return accepted;
};
