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

  it.each(identifierCases)(
    'does not write $name without a top-level source ID',
    async ({ event }) => {
      await process(makePayload({ ...event, source: { ID: 'body-source' } }));
      expect(mockSetVal).not.toHaveBeenCalled();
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
    {
      name: 'pixel page',
      event: {
        pixelEventLabel: 'page_viewed',
        name: 'page_viewed',
        clientId: 'shared-client',
        context: {},
      },
      type: 'page',
    },
    {
      name: 'pixel webhook',
      event: {
        cart_token: 'shared-cart',
        query_parameters: { topic: ['orders_create'], version: ['pixel'] },
      },
      type: 'track',
    },
    {
      name: 'tracker checkout',
      event: { cart_token: 'shared-cart', query_parameters: { topic: ['checkouts_delete'] } },
      type: 'track',
    },
  ])('transforms $name without a source ID or Redis access', async ({ event, type }) => {
    const result = await process(makePayload({ ...event, source: { ID: 'body-source' } }));
    expect(result.type).toBe(type);
    expect(mockGetVal).not.toHaveBeenCalled();
    expect(mockSetVal).not.toHaveBeenCalled();
  });
});
