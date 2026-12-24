import { PlatformError } from '@rudderstack/integrations-lib';
import { process } from './transform';
import { RedisDB } from '../../util/redis/redisConnector';

jest.mock('../../util/redis/redisConnector', () => ({
  RedisDB: {
    getVal: jest.fn(),
    setVal: jest.fn().mockResolvedValue(undefined),
  },
}));

const mockGetVal = RedisDB.getVal as jest.Mock;
const mockSetVal = RedisDB.setVal as jest.Mock;

const makePayload = (event: Record<string, unknown>, source?: { ID: string }) => ({
  request: { body: JSON.stringify(event), query_parameters: event.query_parameters || {} },
  ...(source ? { source } : {}),
});

describe('Shopify source dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetVal.mockResolvedValue(undefined);
  });

  const identifierCases = [
    {
      name: 'pixel identifier',
      event: {
        event: 'rudderIdentifier',
        pixelEventLabel: 'rudderIdentifier',
        action: 'stitchCartTokenToAnonId',
        cartToken: 'shared-cart',
        anonymousId: 'shared-anon',
      },
      key: 'pixel:shared-cart',
      value: ['anonymousId', 'shared-anon'],
      ttl: 43200,
    },
    {
      name: 'tracker identifier',
      event: {
        event: 'rudderSessionIdentifier',
        cartToken: 'shared-cart',
        sessionId: 'shared-session',
      },
      key: 'shared-cart',
      value: ['sessionId', 'shared-session'],
    },
  ];

  it.each(identifierCases)(
    'uses top-level source ID for $name',
    async ({ event, key, value, ttl }) => {
      const body = { ...event, source: { ID: 'body-source' } };
      await process(makePayload(body, { ID: 'top-level-source' }));
      expect(mockSetVal).toHaveBeenCalledWith(
        `top-level-source:${key}`,
        value,
        ...(ttl ? [ttl] : []),
      );
    },
  );

  it.each(identifierCases)(
    'isolates $name writes between sources',
    async ({ event, key, value, ttl }) => {
      await process(makePayload(event, { ID: 'first-source' }));
      await process(makePayload(event, { ID: 'second-source' }));
      expect(mockSetVal.mock.calls).toEqual([
        [`first-source:${key}`, value, ...(ttl ? [ttl] : [])],
        [`second-source:${key}`, value, ...(ttl ? [ttl] : [])],
      ]);
    },
  );

  it.each([
    {
      name: 'pixel event',
      event: {
        pixelEventLabel: 'page_viewed',
        name: 'page_viewed',
        clientId: 'shared-client',
        context: {},
      },
      key: 'pixel:shared-client',
    },
    {
      name: 'tracker event',
      event: {
        cart_token: 'shared-cart',
        query_parameters: { topic: ['checkouts_delete'] },
      },
      key: 'shared-cart',
    },
  ])('reads $name using the top-level source ID', async ({ event, key }) => {
    mockGetVal.mockResolvedValue(null);
    await process(
      makePayload({ ...event, source: { ID: 'body-source' } }, { ID: 'top-level-source' }),
    );
    expect(mockGetVal).toHaveBeenCalledWith(`top-level-source:${key}`);
    expect(mockGetVal).not.toHaveBeenCalledWith(`body-source:${key}`);
  });

  it.each([
    { name: 'no source', source: undefined },
    { name: 'an empty source ID', source: { ID: '' } },
  ])('throws a platform error for $name, ignoring the body source', async ({ source }) => {
    const event = { ...identifierCases[0].event, source: { ID: 'body-source' } };
    const error = await process(makePayload(event, source)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PlatformError);
    expect(error).toHaveProperty('message', 'Source ID is missing in the request');
    expect(error).toHaveProperty('status', 500);
    expect(mockSetVal).not.toHaveBeenCalled();
  });
});
