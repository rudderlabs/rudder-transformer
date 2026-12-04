import {
  InstrumentationError,
  ConfigurationError,
  NetworkError,
  NetworkInstrumentationError,
  RetryableError,
  ThrottledError,
} from '@rudderstack/integrations-lib';
import { handleHttpRequest } from '../../../adapters/network';
import { REFRESH_TOKEN } from '../../../adapters/networkhandler/authConstants';
import { statusClassOf } from '../../../services/destination/destinationIntegration/delivery';
import { getDestinationVersion } from '../../../util/utils';
import {
  base64Convertor,
  getFieldValueFromMessage,
  isHttpStatusRetryable,
  isHttpStatusSuccess,
  isHttpStatusThrottled,
} from '../../util';
import logger from '../../../logger';
import { BASE_PATH, MAX_FIELD_LIST_PAGES, baseUrlFor, getMarketplaceHeaders } from './constants';
import type {
  ZendeskInput,
  ZendeskMessage,
  ZendeskRecord,
  ZendeskResponse,
  ZendeskUser,
} from './types';
import { ZendeskTransportError } from './transportError';

const ZENDESK_INVALID_TOKEN = 'invalid_token';

export const isInvalidOAuthToken = (body: unknown): boolean =>
  typeof body === 'object' &&
  body !== null &&
  'error' in body &&
  body.error === ZENDESK_INVALID_TOKEN;

export const isRefreshTokenError = (error: unknown): error is NetworkError =>
  error instanceof NetworkError && error.authErrorCategory === REFRESH_TOKEN;

export const isRecord = (value: unknown): value is ZendeskRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const recordOf = (value: unknown): ZendeskResponse => (isRecord(value) ? value : {});

export const fieldsOf = (value: unknown): ZendeskRecord => {
  if (isRecord(value)) return value;
  if (typeof value === 'string' || Array.isArray(value))
    return Object.fromEntries(Object.entries(value));
  return {};
};

export const userOf = (response: unknown): ZendeskUser | undefined => {
  const { user } = recordOf(response);
  return isRecord(user) ? user : undefined;
};

export type ZendeskClient = {
  baseUrl: string;
  headers: Record<string, string>;
  destinationId: string;
  subdomain: string;
  accountId?: string;
  request: (method: string, path: string, body?: Record<string, unknown>) => Promise<unknown>;
};

export const isPermanentZendeskError = (error: unknown): error is NetworkError =>
  error instanceof NetworkError &&
  error.authErrorCategory !== REFRESH_TOKEN &&
  statusClassOf(error.status) === '4xx' &&
  !isHttpStatusThrottled(error.status);

export const createClient = (input: ZendeskInput): ZendeskClient => {
  const { Config, ID, version, deliveryAccount } = input.destination;
  const oauth = getDestinationVersion(version) >= 2;
  const subdomain = oauth ? deliveryAccount?.options?.subdomain : Config.domain;
  if (!subdomain)
    throw new ConfigurationError(
      oauth ? 'Zendesk v2 requires a valid OAuth account subdomain' : 'Invalid Zendesk subdomain',
    );
  const token = input.metadata?.secret?.accessToken;
  const headers = {
    'Content-Type': 'application/json',
    ...getMarketplaceHeaders(version),
    Authorization: oauth
      ? `Bearer ${token}`
      : `Basic ${base64Convertor(`${Config.email}/token:${Config.apiToken}`)}`,
  };
  const baseUrl = baseUrlFor(subdomain);
  return {
    baseUrl,
    headers,
    destinationId: ID || input.metadata?.destinationId || '',
    subdomain,
    accountId: oauth ? Config.rudderAccountId : undefined,
    async request(method, path, body) {
      const endpoint = path.startsWith('https://') ? path : `${baseUrl}${path}`;
      const relativePath = new URL(endpoint).pathname.slice(BASE_PATH.length);
      const statTags = {
        destType: 'zendesk',
        feature: 'transformation',
        module: 'router',
        requestMethod: method.toUpperCase(),
        endpointPath: `${BASE_PATH}${relativePath.split('?')[0].replace(/\d+/g, ':id')}`,
        metadata: input.metadata,
      };
      const { httpResponse, processedResponse } =
        body === undefined
          ? await handleHttpRequest(method, endpoint, { headers }, statTags)
          : await handleHttpRequest(method, endpoint, body, { headers }, statTags);
      if (isHttpStatusSuccess(processedResponse.status)) {
        return processedResponse.response;
      }
      const { status, response } = processedResponse;
      const reason = `Zendesk ${method.toUpperCase()} ${path} failed with status ${status}`;
      if (oauth && status === 401 && isInvalidOAuthToken(response)) {
        throw new NetworkError(reason, status, {}, response, REFRESH_TOKEN);
      }
      if (isHttpStatusThrottled(status)) throw new ThrottledError(reason);
      if (isHttpStatusRetryable(status)) {
        const raw: unknown = httpResponse;
        const envelope = recordOf(raw);
        if (envelope.success === false && !recordOf(envelope.response).response)
          throw new ZendeskTransportError(reason, status);
        throw new RetryableError(reason, status);
      }
      throw new NetworkError(reason, status, {}, response);
    },
  };
};

// Zendesk supplies absolute next_page links for offset and cursor pagination. Never follow
// a link outside this account's endpoint or to a different resource.
export const zendeskPageUrl = (next: string, baseUrl: string, path: string): string | undefined => {
  try {
    const url = new URL(next, baseUrl);
    const base = new URL(baseUrl);
    if (
      url.origin !== base.origin ||
      url.username ||
      url.password ||
      url.hash ||
      ![`${base.pathname}${path}`, `${base.pathname}${path.replace(/\.json$/, '')}`].includes(
        url.pathname,
      )
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
};

export class InvalidZendeskPageError extends RetryableError {}

export const paginate = async (
  client: ZendeskClient,
  path: string,
  key: string,
): Promise<unknown[]> => {
  const items: unknown[] = [];
  const seen = new Set<string>();
  let next: string | null = `${client.baseUrl}${path}`;
  while (next) {
    if (seen.size >= MAX_FIELD_LIST_PAGES) {
      logger.warn('Zendesk pagination cap exceeded', {
        destinationId: client.destinationId,
        type: key,
      });
      throw new RetryableError(`Zendesk ${key} exceeded ${MAX_FIELD_LIST_PAGES} pages`, 500);
    }
    const pageUrl = zendeskPageUrl(next, client.baseUrl, path);
    if (!pageUrl || seen.has(pageUrl)) {
      throw new InvalidZendeskPageError(`Invalid Zendesk ${key} pagination`, 500);
    }
    seen.add(pageUrl);
    // eslint-disable-next-line no-await-in-loop -- pages depend on the previous next_page
    const page = recordOf(await client.request('get', pageUrl));
    if (
      !Array.isArray(page?.[key]) ||
      !(
        page.next_page === null ||
        page.next_page === undefined ||
        typeof page.next_page === 'string'
      )
    ) {
      throw new InvalidZendeskPageError(`Malformed Zendesk ${key} response`, 500);
    }
    items.push(...page[key]);
    next = typeof page.next_page === 'string' ? page.next_page : null;
  }
  return items;
};

export const findMembership = async (
  client: ZendeskClient,
  userId: unknown,
  organizationId: unknown,
): Promise<ZendeskRecord | undefined> => {
  const memberships = await paginate(
    client,
    `users/${userId}/organization_memberships.json`,
    'organization_memberships',
  );
  if (memberships.some((item) => !isRecord(item))) {
    throw new InvalidZendeskPageError('Malformed Zendesk organization_memberships response', 500);
  }
  const membership = memberships.find(
    (item) => isRecord(item) && String(item.organization_id) === String(organizationId),
  );
  return isRecord(membership) ? membership : undefined;
};

export const makeDeliveryRequest = (
  client: ZendeskClient,
  path: string,
  body: Record<string, unknown>,
) => ({
  body,
  endpoint: `${client.baseUrl}${path}`,
  endpointPath: `/${path.replace(/\d+/g, ':id')}`,
  method: 'POST',
  headers: client.headers,
});

export const getSourceName = (config: ZendeskInput['destination']['Config']): string => {
  const { sourceName } = config;
  if (sourceName != null && typeof sourceName !== 'string')
    throw new TypeError('sourceName?.trim is not a function');
  if (sourceName?.trim()?.toLowerCase() === 'zendesk') {
    throw new ConfigurationError('Invalid source name. The source name `zendesk` is not allowed.');
  }
  return sourceName || 'Rudder';
};

export const requireUserId = (message: ZendeskMessage): string | number => {
  if (!message.userId)
    throw new InstrumentationError(`UserId is a mandatory field for ${message.type}`);
  return message.userId;
};

export const getTrackUser = (
  message: ZendeskMessage,
): { userId: string | number; email: unknown; traits: ZendeskRecord } => {
  const userId = requireUserId(message);
  const traits = fieldsOf(getFieldValueFromMessage(message, 'traits'));
  const { email } = traits;
  if (!email) {
    throw new InstrumentationError('email not found in traits.');
  }
  return { userId, email, traits };
};

export const findUser = async (
  client: ZendeskClient,
  email?: unknown,
): Promise<ZendeskUser | undefined> => {
  if (!email) return undefined;
  const result = await client.request(
    'get',
    `users/search.json?query=${encodeURIComponent(String(email))}`,
  );
  const response = recordOf(result);
  const first = Array.isArray(response.users) ? response.users[0] : undefined;
  return response.count === 0 || !isRecord(first) ? undefined : first;
};

export const createUser = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
  traits: ZendeskRecord,
): Promise<ZendeskUser> => {
  let response: unknown;
  try {
    response = await client.request('post', 'users/create_or_update.json', {
      user: {
        name: traits.name,
        email: traits.email,
        external_id: message.userId,
        ...(config.createUsersAsVerified ? { verified: true } : {}),
      },
    });
  } catch (error) {
    if (!isPermanentZendeskError(error)) throw error;
  }
  const user = userOf(response);
  if (!user?.id) {
    if (message.type === 'track') {
      throw new NetworkError(
        `Failed to fetch user with email: ${traits.email} due to Couldn't find user: ${traits.name}`,
        400,
      );
    }
    throw new NetworkInstrumentationError(`Couldn't find user: ${traits.name}`);
  }
  return user;
};
