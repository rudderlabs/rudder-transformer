const { process } = require('./transform');
const { RedisDB } = require('../../util/redis/redisConnector');

jest.mock('../../util/redis/redisConnector', () => ({
  RedisDB: {
    getVal: jest.fn(),
    setVal: jest.fn().mockResolvedValue(undefined),
  },
}));

const makePayload = (event, source) => ({
  request: { body: JSON.stringify(event), query_parameters: event.query_parameters || {} },
  ...(source ? { source } : {}),
});

describe('Shopify source dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    RedisDB.setVal.mockResolvedValue(undefined);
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
      value: ['sessionId', 'shared-session'],
    },
  ];

  it.each(identifierCases)('uses top-level source ID for $name', async ({ event, value, ttl }) => {
    const body = { ...event, source: { ID: 'body-source' } };
    await process(makePayload(body, { ID: 'top-level-source' }));
    expect(RedisDB.setVal).toHaveBeenCalledWith(
      'top-level-source:pixel:shared-cart',
      value,
      ...(ttl ? [ttl] : []),
    );
  });

  it.each(identifierCases)(
    'isolates $name writes between sources',
    async ({ event, value, ttl }) => {
      await process(makePayload(event, { ID: 'first-source' }));
      await process(makePayload(event, { ID: 'second-source' }));
      expect(RedisDB.setVal.mock.calls).toEqual([
        ['first-source:pixel:shared-cart', value, ...(ttl ? [ttl] : [])],
        ['second-source:pixel:shared-cart', value, ...(ttl ? [ttl] : [])],
      ]);
    },
  );

  it.each(identifierCases)(
    'does not write $name without a top-level source ID',
    async ({ event }) => {
      await process(makePayload({ ...event, source: { ID: 'body-source' } }));
      expect(RedisDB.setVal).not.toHaveBeenCalled();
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
      key: 'shared-client',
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
    RedisDB.getVal.mockResolvedValue(null);
    await process(
      makePayload({ ...event, source: { ID: 'body-source' } }, { ID: 'top-level-source' }),
    );
    expect(RedisDB.getVal).toHaveBeenCalledWith(`top-level-source:pixel:${key}`);
    expect(RedisDB.getVal).not.toHaveBeenCalledWith(`body-source:pixel:${key}`);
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
      name: 'tracker checkout',
      event: { cart_token: 'shared-cart', query_parameters: { topic: ['checkouts_delete'] } },
      type: 'track',
    },
  ])('transforms $name without a source ID or Redis access', async ({ event, type }) => {
    const result = await process(makePayload({ ...event, source: { ID: 'body-source' } }));
    expect(result.type).toBe(type);
    expect(RedisDB.getVal).not.toHaveBeenCalled();
    expect(RedisDB.setVal).not.toHaveBeenCalled();
  });

  it('does not treat the write key as a source ID', async () => {
    const event = {
      pixelEventLabel: 'page_viewed',
      name: 'page_viewed',
      clientId: 'shared-client',
      context: {},
      query_parameters: { writeKey: ['write-key'] },
    };
    const result = await process(makePayload(event, { writeKey: 'write-key' }));
    expect(result.type).toBe('page');
    expect(RedisDB.getVal).not.toHaveBeenCalled();
  });
});
