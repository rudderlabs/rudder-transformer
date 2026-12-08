import { RetryableError } from '@rudderstack/integrations-lib';
import { handleHttpRequest } from '../../../adapters/network';
import { createClient, findUser, makeDeliveryRequest } from './utils';
import type { ZendeskInput } from './types';

jest.mock('../../../adapters/network', () => ({ handleHttpRequest: jest.fn() }));

const makeInput = (version: number): ZendeskInput =>
  ({
    destination: {
      ID: 'zendesk-test',
      version,
      Config: {
        ...(version === 1 ? { domain: 'example' } : {}),
        email: 'user@example.com',
        apiToken: 'api-token',
        rudderAccountId: 'account',
      },
      deliveryAccount: {
        id: 'account',
        accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
        options: { subdomain: 'linkedhelp' },
      },
    },
    metadata: { secret: { accessToken: 'oauth-token' } },
    message: { type: 'track' },
  }) as unknown as ZendeskInput;

beforeEach(() => (handleHttpRequest as jest.Mock).mockReset());

describe('Zendesk transport', () => {
  it('uses a plain RetryableError when no HTTP response is available', async () => {
    (handleHttpRequest as jest.Mock).mockResolvedValue({
      httpResponse: { success: false, response: {} },
      processedResponse: { status: 503, response: {} },
    });

    try {
      await createClient(makeInput(2)).request('get', 'user_fields.json');
      throw new Error('Expected a retryable failure');
    } catch (error) {
      expect(error?.constructor).toBe(RetryableError);
      expect(error).toMatchObject({ status: 503 });
    }
  });

  it.each([
    {
      version: 1,
      header: `Basic ${Buffer.from('user@example.com/token:api-token').toString('base64')}`,
      marketplaceHeaders: {
        'X-Zendesk-Marketplace-Name': 'RudderStack',
        'X-Zendesk-Marketplace-Organization-Id': '3339',
        'X-Zendesk-Marketplace-App-Id': '263241',
      },
    },
    {
      version: 2,
      header: 'Bearer oauth-token',
      marketplaceHeaders: {
        'X-Zendesk-Marketplace-Name': 'RudderStack',
        'X-Zendesk-Marketplace-Organization-Id': '5495',
        'X-Zendesk-Marketplace-App-Id': '1325066',
      },
    },
  ])(
    'applies v$version authentication and Marketplace headers to transform and delivery requests',
    async ({ version, header, marketplaceHeaders }) => {
      (handleHttpRequest as jest.Mock).mockResolvedValue({
        processedResponse: { status: 200, response: {} },
      });
      const client = createClient(makeInput(version));
      const subdomain = version === 1 ? 'example' : 'linkedhelp';
      expect(client.subdomain).toBe(subdomain);
      await client.request('post', 'users/create_or_update.json', { user: { name: 'Test' } });
      await findUser(client, 'user+test@example.com');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: header,
        ...marketplaceHeaders,
      };
      expect(handleHttpRequest).toHaveBeenNthCalledWith(
        1,
        'post',
        `https://${subdomain}.zendesk.com/api/v2/users/create_or_update.json`,
        { user: { name: 'Test' } },
        { headers },
        expect.objectContaining({ endpointPath: '/api/v2/users/create_or_update.json' }),
      );
      expect(handleHttpRequest).toHaveBeenNthCalledWith(
        2,
        'get',
        `https://${subdomain}.zendesk.com/api/v2/users/search.json?query=user%2Btest%40example.com`,
        { headers },
        expect.objectContaining({ endpointPath: '/api/v2/users/search.json' }),
      );
      expect(makeDeliveryRequest(client, 'users/1/events', { event: {} }).headers).toEqual(headers);
    },
  );

  it.each([
    {
      name: 'v2 invalid_token 401',
      status: 401,
      version: 2,
      response: { error: 'invalid_token' },
      auth: 'REFRESH_TOKEN',
    },
    {
      name: 'v2 other 401',
      status: 401,
      version: 2,
      response: { error: 'unauthorized', error_description: 'invalid_token' },
      auth: undefined,
    },
    { name: 'v2 empty 401', status: 401, version: 2, response: {}, auth: undefined },
    { name: 'v2 null 401', status: 401, version: 2, response: null, auth: undefined },
    {
      name: 'v2 non-JSON 401',
      status: 401,
      version: 2,
      response: '{"error":"invalid_token"}',
      auth: undefined,
    },
    {
      name: 'v1 invalid_token 401',
      status: 401,
      version: 1,
      response: { error: 'invalid_token' },
      auth: undefined,
    },
    { name: 'v2 429', status: 429, version: 2, response: {}, auth: undefined },
    { name: 'v2 503', status: 503, version: 2, response: {}, auth: undefined },
  ])('classifies $name correctly', async ({ status, version, response, auth }) => {
    (handleHttpRequest as jest.Mock).mockResolvedValue({
      processedResponse: { status, response },
    });
    try {
      await createClient(makeInput(version)).request('get', 'user_fields.json');
      throw new Error('Expected an HTTP failure');
    } catch (error) {
      expect(error).toMatchObject({ status });
      expect((error as { authErrorCategory?: string }).authErrorCategory || undefined).toBe(auth);
    }
  });
});
