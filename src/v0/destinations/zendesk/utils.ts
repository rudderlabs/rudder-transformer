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
import type { ZendeskInput, ZendeskMessage } from './types';
import { ZendeskTransportError } from './transportError';

const ZENDESK_INVALID_TOKEN = 'invalid_token';

export const isInvalidOAuthToken = (body: unknown): boolean =>
  typeof body === 'object' &&
  body !== null &&
  'error' in body &&
  body.error === ZENDESK_INVALID_TOKEN;

export type ZendeskClient = {
  baseUrl: string;
  headers: Record<string, string>;
  destinationId: string;
  subdomain: string;
  accountId?: string;
  request: (method: string, path: string, body?: Record<string, unknown>) => Promise<any>;
};

export const isPermanentZendeskError = (error: unknown): error is NetworkError =>
  error instanceof NetworkError &&
  error.authErrorCategory !== REFRESH_TOKEN &&
  statusClassOf(error.status) === '4xx' &&
  !isHttpStatusThrottled(error.status);

export const createClient = (input: ZendeskInput): ZendeskClient => {
  const { Config, ID, version, deliveryAccount } = input.destination;
  const oauth = getDestinationVersion(version) >= 2;
  const subdomain = (oauth ? deliveryAccount?.options?.subdomain : Config.domain)!;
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
        const raw = httpResponse as unknown as
          | {
              success: boolean;
              response?: { response?: unknown };
            }
          | undefined;
        if (raw && !raw.success && !raw.response?.response)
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
): Promise<Record<string, any>[]> => {
  const items: Record<string, any>[] = [];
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
    const page = await client.request('get', pageUrl);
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
    next = page.next_page ?? null;
  }
  return items;
};

export const findMembership = async (
  client: ZendeskClient,
  userId: string | number,
  organizationId: string | number,
): Promise<Record<string, any> | undefined> => {
  const memberships = await paginate(
    client,
    `users/${userId}/organization_memberships.json`,
    'organization_memberships',
  );
  if (memberships.some((item) => !item || typeof item !== 'object')) {
    throw new InvalidZendeskPageError('Malformed Zendesk organization_memberships response', 500);
  }
  return memberships.find((item) => String(item.organization_id) === String(organizationId));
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
): { userId: string | number; email: unknown; traits: Record<string, any> } => {
  const userId = requireUserId(message);
  const traits = getFieldValueFromMessage(message, 'traits') || {};
  const { email } = traits;
  if (!email) {
    throw new InstrumentationError('email not found in traits.');
  }
  return { userId, email, traits };
};

export const findUser = async (client: ZendeskClient, email?: unknown): Promise<any> => {
  if (!email) return undefined;
  const result = await client.request(
    'get',
    `users/search.json?query=${encodeURIComponent(String(email))}`,
  );
  return result?.count === 0 ? undefined : result?.users?.[0];
};

export const createUser = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
  traits: Record<string, any>,
): Promise<any> => {
  let response;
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
  if (!response?.user?.id) {
    if (message.type === 'track') {
      throw new NetworkError(
        `Failed to fetch user with email: ${traits.email} due to Couldn't find user: ${traits.name}`,
        400,
      );
    }
    throw new NetworkInstrumentationError(`Couldn't find user: ${traits.name}`);
  }
  return response.user;
};
