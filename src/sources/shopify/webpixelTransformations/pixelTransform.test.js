const { processPixelWebEvents, extractCartToken } = require('./pixelTransform');
const { RedisDB } = require('../../../util/redis/redisConnector');
const { PIXEL_EVENT_TOPICS } = require('../config');

jest.mock('../../../util/redis/redisConnector');
jest.mock('../../../util/stats');
jest.mock('../../../logger');

describe('pixelTransform', () => {
  const sourceId = 'shopify-pixel-source';
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('extractCartToken', () => {
    const testCases = [
      {
        name: 'should extract cart token from valid path',
        input: {
          name: PIXEL_EVENT_TOPICS.CHECKOUT_STARTED,
          payload: { checkout_url: '/checkout/cn/abc123' },
          context: {
            document: {
              location: {
                pathname: '/checkout/cn/abc123',
              },
            },
          },
          query_parameters: { writeKey: 'test' },
        },
        expected: 'abc123',
      },
      {
        name: 'should return undefined for invalid event type',
        input: {
          name: 'invalid_event',
          payload: { checkout_url: '/checkout/cn/abc123' },
          query_parameters: { writeKey: 'test' },
        },
        expected: undefined,
      },
      {
        name: 'should return undefined for malformed path',
        input: {
          name: PIXEL_EVENT_TOPICS.CHECKOUT_STARTED,
          payload: { checkout_url: 'invalid_path' },
          query_parameters: { writeKey: 'test' },
        },
        expected: undefined,
      },
    ];

    test.each(testCases)('$name', ({ input, expected }) => {
      const result = extractCartToken(input);
      expect(result).toBe(expected);
    });
  });

  describe('processPixelWebEvents', () => {
    const testCases = [
      {
        name: 'should process PAGE_VIEWED event',
        input: {
          name: PIXEL_EVENT_TOPICS.PAGE_VIEWED,
          clientId: 'test-client',
          id: 'test-id',
          timestamp: '2024-01-01',
          context: {},
          query_parameters: { writeKey: 'test' },
        },
        expected: {
          type: 'page',
          anonymousId: 'test-client',
          messageId: 'test-id',
          timestamp: '2024-01-01',
        },
      },
      {
        name: 'should return NO_OPERATION_SUCCESS for invalid event',
        input: {
          name: 'INVALID_EVENT',
          clientId: 'test-client',
          query_parameters: { writeKey: 'test' },
        },
        expected: {
          outputToSource: {
            body: 'T0s=',
            contentType: 'text/plain',
          },
          statusCode: 200,
        },
      },
    ];

    test.each(testCases)('$name', async ({ input, expected }) => {
      RedisDB.getVal.mockResolvedValue(null);
      const result = await processPixelWebEvents(input, sourceId);
      expect(result).toMatchObject(expected);
    });

    it('should extract email from checkout data to context.traits.email for checkout_completed', async () => {
      RedisDB.getVal.mockResolvedValue(null);
      RedisDB.setVal.mockResolvedValue(null);

      const input = {
        name: PIXEL_EVENT_TOPICS.CHECKOUT_COMPLETED,
        clientId: 'test-client',
        id: 'test-id',
        timestamp: '2024-01-01',
        context: {
          document: {
            location: {
              pathname: '/checkout/cn/abc123',
            },
          },
        },
        data: {
          checkout: {
            email: 'user@example.com',
            token: 'abc123',
            lineItems: [],
            totalPrice: { amount: 100 },
            currencyCode: 'USD',
          },
        },
        query_parameters: { writeKey: 'test' },
      };

      const result = await processPixelWebEvents(input, sourceId);
      expect(result.context.traits.email).toBe('user@example.com');
    });

    it('should not set context.traits.email when checkout email is empty', async () => {
      RedisDB.getVal.mockResolvedValue(null);
      RedisDB.setVal.mockResolvedValue(null);

      const input = {
        name: PIXEL_EVENT_TOPICS.CHECKOUT_STARTED,
        clientId: 'test-client',
        id: 'test-id',
        timestamp: '2024-01-01',
        context: {
          document: {
            location: {
              pathname: '/checkout/cn/abc123',
            },
          },
        },
        data: {
          checkout: {
            email: '',
            token: 'abc123',
            lineItems: [],
            totalPrice: { amount: 100 },
            currencyCode: 'USD',
          },
        },
        query_parameters: { writeKey: 'test' },
      };

      const result = await processPixelWebEvents(input, sourceId);
      expect(result.context.traits?.email).toBeUndefined();
    });

    it('should not set context.traits.email for non-checkout events', async () => {
      RedisDB.getVal.mockResolvedValue(null);

      const input = {
        name: PIXEL_EVENT_TOPICS.PAGE_VIEWED,
        clientId: 'test-client',
        id: 'test-id',
        timestamp: '2024-01-01',
        context: {},
        query_parameters: { writeKey: 'test' },
      };

      const result = await processPixelWebEvents(input, sourceId);
      expect(result.context.traits?.email).toBeUndefined();
    });

    it('should attach userId from Redis if available', async () => {
      RedisDB.getVal.mockResolvedValue({ userId: 'test-user' });

      const input = {
        name: PIXEL_EVENT_TOPICS.PAGE_VIEWED,
        clientId: 'test-client',
        id: 'test-id',
        timestamp: '2024-01-01',
        context: {},
        query_parameters: { writeKey: 'test' },
      };

      const result = await processPixelWebEvents(input, sourceId);
      expect(result.userId).toBe('test-user');
      expect(RedisDB.getVal).toHaveBeenCalledWith(`${sourceId}:pixel:test-client`);
    });

    it('scopes cart and client mappings to the source ID', async () => {
      RedisDB.getVal.mockResolvedValue(null);
      RedisDB.setVal.mockResolvedValue(null);
      const input = {
        name: PIXEL_EVENT_TOPICS.CHECKOUT_STARTED,
        clientId: 'shared-client',
        id: 'test-id',
        context: { document: { location: { pathname: '/checkout/cn/shared-cart' } } },
        data: { checkout: { token: 'shared-cart', lineItems: [] } },
        query_parameters: { writeKey: 'test' },
      };

      await processPixelWebEvents(input, sourceId);
      await processPixelWebEvents(input, 'shopify-pixel-source-2');

      expect(RedisDB.getVal.mock.calls).toEqual([
        [`${sourceId}:pixel:shared-client`],
        ['shopify-pixel-source-2:pixel:shared-client'],
      ]);
      expect(RedisDB.setVal.mock.calls).toEqual([
        [`${sourceId}:pixel:shared-cart`, ['anonymousId', 'shared-client'], 43200],
        ['shopify-pixel-source-2:pixel:shared-cart', ['anonymousId', 'shared-client'], 43200],
      ]);
    });

    it('does not reuse a client mapping from another source', async () => {
      const dataByKey = {
        [`${sourceId}:pixel:shared-client`]: { userId: 'first-user' },
      };
      RedisDB.getVal.mockImplementation(async (key) => dataByKey[key] ?? null);
      const input = {
        name: PIXEL_EVENT_TOPICS.PAGE_VIEWED,
        clientId: 'shared-client',
        id: 'test-id',
        context: {},
        query_parameters: { writeKey: 'test' },
      };

      const firstResult = await processPixelWebEvents(input, sourceId);
      const secondResult = await processPixelWebEvents(input, 'shopify-pixel-source-2');
      expect(firstResult.userId).toBe('first-user');
      expect(secondResult.userId).toBeUndefined();
      expect(RedisDB.getVal.mock.calls).toEqual([
        [`${sourceId}:pixel:shared-client`],
        ['shopify-pixel-source-2:pixel:shared-client'],
      ]);
    });

    it('does not access Redis when the source ID is missing', async () => {
      const input = {
        name: PIXEL_EVENT_TOPICS.CHECKOUT_STARTED,
        clientId: 'shared-client',
        id: 'test-id',
        context: { document: { location: { pathname: '/checkout/cn/shared-cart' } } },
        data: { checkout: { token: 'shared-cart', lineItems: [] } },
        query_parameters: { writeKey: 'test' },
      };

      const result = await processPixelWebEvents(input);
      expect(result.type).toBe('track');
      expect(RedisDB.getVal).not.toHaveBeenCalled();
      expect(RedisDB.setVal).not.toHaveBeenCalled();
    });
  });
});
