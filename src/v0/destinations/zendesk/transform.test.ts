const { process, processRouterDest } = require('./transform');
import { handleHttpRequest } from '../../../adapters/network';

jest.mock('../../../adapters/network');

const httpRequest = handleHttpRequest as jest.Mock;
const token = 'zendesk-private-oauth-token';
const v1Config = { email: 'agent@example.com', apiToken: 'legacy-private-token', domain: 'legacy' };
const v2Config = {
  rudderAccountId: 'account-id',
  createUsersAsVerified: true,
  sourceName: 'Rudder',
};
const account = {
  id: 'account-id',
  accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
  options: { subdomain: 'oauth-tenant' },
};
const metadata = { jobId: 1, secret: { accessToken: token } };
const identify = {
  type: 'identify',
  userId: 'user-1',
  traits: { name: 'Test User', email: 'user@example.com' },
};
const group = {
  type: 'group',
  userId: 'user-1',
  traits: { name: 'Test Organization' },
  context: { traits: { name: 'Test User', email: 'user@example.com' } },
};
const track = {
  type: 'track',
  userId: 'user-1',
  event: 'Signed Up',
  context: { traits: { email: 'user@example.com', name: 'Test User' } },
};
const makeEvent = (version: number | undefined, message: Record<string, unknown> = identify) => ({
  destination: { version, Config: v2Config, deliveryAccount: account },
  metadata,
  message,
});

beforeEach(() => {
  httpRequest.mockReset();
  httpRequest.mockImplementation(async (method, url) => {
    if (url.includes('organization_memberships')) {
      return { processedResponse: { status: 200, response: { organization_memberships: [] } } };
    }
    if (url.includes('users/search')) {
      return { processedResponse: { status: 200, response: { count: 1, users: [{ id: 12 }] } } };
    }
    if (url.includes('organizations/create_or_update')) {
      return { processedResponse: { status: 200, response: { organization: { id: 34 } } } };
    }
    if (url.includes('users/create_or_update')) {
      return { processedResponse: { status: 200, response: { user: { id: 12 } } } };
    }
    return {
      processedResponse: { status: 200, response: { user_fields: [], organization_fields: [] } },
    };
  });
});

describe('Zendesk integration-major authentication', () => {
  it.each([
    { name: 'absent', version: undefined },
    { name: 'zero', version: 0 },
    { name: 'one', version: 1 },
  ])('uses legacy Basic credentials for $name version', async ({ version }) => {
    const event = {
      ...makeEvent(version),
      destination: { ...makeEvent(version).destination, Config: v1Config },
    };
    const responses = await process(event);
    const expectedHeader = `Basic ${Buffer.from('agent@example.com/token:legacy-private-token').toString('base64')}`;
    expect(responses[0].headers.Authorization).toBe(expectedHeader);
    expect(responses[0].endpoint).toBe(
      'https://legacy.zendesk.com/api/v2/users/create_or_update.json',
    );
    expect(
      httpRequest.mock.calls.every((call) => JSON.stringify(call).includes(expectedHeader)),
    ).toBe(true);
  });

  it.each([
    { name: 'identify', message: identify, endpoint: 'users/create_or_update.json' },
    { name: 'group', message: group, endpoint: 'organization_memberships.json' },
    { name: 'track', message: track, endpoint: 'users/12/events' },
  ])(
    'uses Bearer auth for every $name intermediate call and final request',
    async ({ message, endpoint }) => {
      const result = await processRouterDest([makeEvent(2, message)], {});
      const response = result[0].batchedRequest;
      const requests = Array.isArray(response) ? response : [response];
      expect(requests.at(-1).endpoint).toBe(`https://oauth-tenant.zendesk.com/api/v2/${endpoint}`);
      expect(requests.every((request) => request.headers.Authorization === `Bearer ${token}`)).toBe(
        true,
      );
      const marketplaceHeaders = {
        'X-Zendesk-Marketplace-Name': 'RudderStack',
        'X-Zendesk-Marketplace-Organization-Id': '3339',
        'X-Zendesk-Marketplace-App-Id': '263241',
      };
      expect(requests.at(-1).headers).toMatchObject(marketplaceHeaders);
      expect(httpRequest.mock.calls.length).toBeGreaterThan(0);
      for (const [, url, ...args] of httpRequest.mock.calls) {
        expect(url).toMatch(/^https:\/\/oauth-tenant\.zendesk\.com\/api\/v2\//);
        const sentHeaders = args.find((arg) => arg?.headers)?.headers;
        expect(sentHeaders).toMatchObject({
          Authorization: `Bearer ${token}`,
          ...marketplaceHeaders,
        });
      }
    },
  );

  it.each([
    {
      name: 'missing account',
      destination: { deliveryAccount: undefined },
      error: 'linked DESTINATION_ZENDESK_OAUTH account',
    },
    {
      name: 'missing linked account ID',
      destination: { Config: { ...v2Config, rudderAccountId: undefined } },
      error: 'linked DESTINATION_ZENDESK_OAUTH account',
    },
    {
      name: 'mismatched linked account ID',
      destination: { Config: { ...v2Config, rudderAccountId: 'other-account' } },
      error: 'linked DESTINATION_ZENDESK_OAUTH account',
    },
    {
      name: 'wrong account',
      destination: { deliveryAccount: { ...account, accountDefinitionName: 'OTHER' } },
      error: 'linked DESTINATION_ZENDESK_OAUTH account',
    },
    {
      name: 'missing subdomain',
      destination: { deliveryAccount: { ...account, options: {} } },
      error: 'valid subdomain',
    },
    {
      name: 'domain suffix',
      destination: { deliveryAccount: { ...account, options: { subdomain: 'foo.zendesk.com' } } },
      error: 'valid subdomain',
    },
    {
      name: 'invalid URL characters',
      destination: { deliveryAccount: { ...account, options: { subdomain: 'foo@other.test/' } } },
      error: 'valid subdomain',
    },
    {
      name: 'leading hyphen',
      destination: { deliveryAccount: { ...account, options: { subdomain: '-foo' } } },
      error: 'valid subdomain',
    },
    {
      name: 'oversize label',
      destination: { deliveryAccount: { ...account, options: { subdomain: 'a'.repeat(64) } } },
      error: 'valid subdomain',
    },
  ])('rejects $name without network calls', async ({ destination, error }) => {
    const input = makeEvent(2);
    await expect(
      processRouterDest([{ ...input, destination: { ...input.destination, ...destination } }], {}),
    ).resolves.toEqual([expect.objectContaining({ error: expect.stringContaining(error) })]);
    expect(httpRequest).not.toHaveBeenCalled();
  });

  it.each([undefined, '', '   ', 'bad\r\nheader'])(
    'rejects missing or unsafe OAuth token (%s)',
    async (accessToken) => {
      const input = { ...makeEvent(2), metadata: { secret: { accessToken } } };
      const result = await processRouterDest([input], {});
      expect(result[0]).toEqual(
        expect.objectContaining({
          error: expect.stringContaining('Zendesk OAuth access token is unavailable'),
          authErrorCategory: 'REFRESH_TOKEN',
        }),
      );
      expect(httpRequest).not.toHaveBeenCalled();
    },
  );

  it('rejects v2 on the processor route even when a token is supplied', async () => {
    await expect(process(makeEvent(2), { requestId: 'processor-request' })).rejects.toThrow(
      'Zendesk v2 requires router transformation',
    );
    expect(httpRequest).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'identify field lookup', message: identify, failingUrl: 'user_fields.json' },
    { name: 'identify user write', message: identify, failingUrl: 'users/create_or_update.json' },
    {
      name: 'group organization write',
      message: group,
      failingUrl: 'organizations/create_or_update.json',
    },
    { name: 'track user lookup', message: track, failingUrl: 'users/search.json' },
  ])('signals refresh for a v2 401 during $name', async ({ message, failingUrl }) => {
    const success = httpRequest.getMockImplementation()!;
    httpRequest.mockImplementation(async (...args) =>
      args[1].includes(failingUrl)
        ? { processedResponse: { status: 401, response: { error: 'Unauthorized' } } }
        : success(...args),
    );
    const response = await processRouterDest([makeEvent(2, message)], {});
    expect(response[0]).toMatchObject({ authErrorCategory: 'REFRESH_TOKEN', statusCode: 401 });
  });

  it('retains the legacy failure behavior for a v1 intermediate 401', async () => {
    httpRequest.mockResolvedValue({ processedResponse: { status: 401, response: {} } });
    const legacy = makeEvent(1, identify);
    const response = await processRouterDest(
      [{ ...legacy, destination: { ...legacy.destination, Config: v1Config } }],
      {},
    );
    expect(response[0]).not.toHaveProperty('authErrorCategory', 'REFRESH_TOKEN');
    expect(httpRequest.mock.calls[0][2].headers).not.toHaveProperty('X-Zendesk-Marketplace-Name');
  });

  it('keeps v1 and v2 credentials separate within a mixed router batch', async () => {
    const legacy = makeEvent(1);
    const result = await processRouterDest(
      [{ ...legacy, destination: { ...legacy.destination, Config: v1Config } }, makeEvent(2)],
      {},
    );
    expect(result[0].batchedRequest[0].headers.Authorization).toMatch(/^Basic /);
    expect(result[0].batchedRequest[0].headers['X-Zendesk-Marketplace-Name']).toBe('RudderStack');
    expect(httpRequest.mock.calls[0][2].headers).not.toHaveProperty('X-Zendesk-Marketplace-Name');
    expect(result[1].batchedRequest[0].headers.Authorization).toBe(`Bearer ${token}`);
  });
});
