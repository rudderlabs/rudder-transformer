import { processRouterDest } from './transform';
import { httpGET, httpPOST } from '../../../adapters/network';

jest.mock('../../../adapters/network');

const mockGet = httpGET as jest.Mock;
const mockPost = httpPOST as jest.Mock;

const LEAD_IDS: Record<string, number> = { 'acct-a': 111, 'acct-b': 222 };
const ok = (data: unknown) => ({ success: true, response: { status: 200, data } });
const accountOf = (url: string) => new URL(url).hostname.split('.')[0];

const identify = (
  ID: string,
  accountId: string | undefined,
  message: Record<string, unknown>,
  config: Record<string, unknown> = {},
) => ({
  message: { type: 'identify', ...message },
  metadata: { jobId: 1 },
  destination: {
    ID,
    Config: {
      accountId,
      clientId: 'client',
      clientSecret: 'secret',
      createIfNotExist: true,
      ...config,
    },
  },
});

const leadIdFor = async (event: ReturnType<typeof identify>) => {
  const [output] = await processRouterDest([event], {});
  return output.batchedRequest.body.JSON.input[0].id;
};

describe('marketo router transform', () => {
  let leadExists: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
    leadExists = true;
    mockGet.mockImplementation(async (url: string) => {
      if (url.endsWith('/identity/oauth/token')) {
        return ok({ access_token: `token-${accountOf(url)}`, expires_in: 3600 });
      }
      return ok({ success: true, result: leadExists ? [{ id: LEAD_IDS[accountOf(url)] }] : [] });
    });
    mockPost.mockImplementation(async (url: string) =>
      ok({ success: true, result: [{ id: LEAD_IDS[accountOf(url)], status: 'created' }] }),
    );
  });

  const cases = [
    { name: 'email lookup', message: { traits: { email: 'a@example.com' } }, exists: true },
    { name: 'userId lookup', message: { userId: 'user-1', traits: { plan: 'x' } }, exists: true },
    {
      name: 'anonymousId lookup',
      message: { anonymousId: 'anon-1', traits: { plan: 'x' } },
      exists: true,
    },
    { name: 'lead creation', message: { userId: 'user-2', traits: { plan: 'x' } }, exists: false },
  ];

  it.each(cases)('keeps cached lead ids per destination: $name', async ({ message, exists }) => {
    leadExists = exists;
    expect(await leadIdFor(identify('dest-a', 'acct-a', message))).toBe(111);
    expect(await leadIdFor(identify('dest-b', 'acct-b', message))).toBe(222);

    // later events of the same destination are still served from the cache
    mockGet.mockClear();
    mockPost.mockClear();
    expect(await leadIdFor(identify('dest-a', 'acct-a', message))).toBe(111);
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('ignores an ID key inside the destination config', async () => {
    const message = { traits: { email: 'b@example.com' } };
    expect(await leadIdFor(identify('dest-a', 'acct-a', message))).toBe(111);
    expect(await leadIdFor(identify('dest-b', 'acct-b', message, { ID: 'dest-a' }))).toBe(222);
  });

  it.each([
    { name: 'no userId and anonymousId', message: { traits: { email: 'd@example.com' } } },
    { name: 'an object as email', message: { traits: { email: { value: 'd@example.com' } } } },
    { name: 'an object as userId', message: { userId: { id: 1 }, traits: { plan: 'x' } } },
  ])('aborts without creating a lead for an event with $name', async ({ message }) => {
    leadExists = false;
    const [output] = await processRouterDest([identify('dest-a', 'acct-a', message)], {});
    expect(output).toMatchObject({
      statusCode: 400,
      error: 'email, userId or anonymousId must be a string or a number',
    });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it.each([
    'other.example/x?y=',
    'other.example#',
    'user@other.example:443/',
    'a.b',
    '',
    undefined,
  ])('aborts without any request when accountId is %p', async (accountId) => {
    const event = identify('dest-c', accountId, { traits: { email: 'c@example.com' } });
    const [output] = await processRouterDest([event], {});
    expect(output).toMatchObject({
      statusCode: 400,
      error: 'Invalid Marketo Munchkin Account ID',
    });
    expect(mockGet).not.toHaveBeenCalled();
  });
});
