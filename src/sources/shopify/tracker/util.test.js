const {
  getShopifyTopic,
  getProductsListFromLineItems,
  validateLineItems,
  checkAndUpdateCartItems,
  getHashLineItems,
  getAnonymousIdAndSessionId,
  getCartToken,
  createPropertiesForEcomEvent,
  extractEmailFromPayload,
  getDataFromRedis,
} = require('./util');
const { RedisDB } = require('../../../util/redis/redisConnector');
const stats = require('../../../util/stats');
const { InstrumentationError } = require('@rudderstack/integrations-lib');

const malformedLineItems = [
  'x',
  '',
  {},
  { 0: { id: 1 } },
  123,
  0,
  false,
  [null],
  ['x'],
  [1],
  [[1]],
];
const absentLineItems = [undefined, null, []];
const lineItemsError = new InstrumentationError('Invalid line_items: expected an array of objects');

jest.mock('ioredis', () => require('../../../../test/__mocks__/redis'));
jest.mock('../../../util/stats', () => ({
  increment: jest.fn(),
}));

describe('Shopify Utils Test', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Fetching Shopify Topic Test Cases', () => {
    it('Invalid Topic Test', () => {
      const input = {
        query_parameters: {},
      };
      const expectedOutput = {
        error: 'Invalid topic in query_parameters',
      };
      try {
        getShopifyTopic(input);
      } catch (error) {
        expect(error.message).toEqual(expectedOutput.error);
      }
    });

    it('No Topic Found Test', () => {
      const input = {
        query_parameters: {
          topic: [],
        },
      };
      const expectedOutput = {
        error: 'Topic not found',
      };
      try {
        getShopifyTopic(input);
      } catch (error) {
        expect(error.message).toEqual(expectedOutput.error);
      }
    });

    it('Successfully fetched topic Test', () => {
      const input = {
        query_parameters: {
          topic: ['<shopify_topic>'],
        },
      };
      const expectedOutput = '<shopify_topic>';
      const actualOutput = getShopifyTopic(input);
      expect(actualOutput).toEqual(expectedOutput);
    });

    it('Empty Query Params Test', () => {
      const input = {
        randomKey: 'randomValue',
      };
      const expectedOutput = {
        error: 'Query_parameters is missing',
      };
      try {
        getShopifyTopic(input);
      } catch (error) {
        expect(error.message).toEqual(expectedOutput.error);
      }
    });

    it('should extract topic from query parameters', () => {
      const event = {
        query_parameters: {
          topic: ['checkouts_update'],
        },
      };
      expect(getShopifyTopic(event)).toBe('checkouts_update');
    });
  });

  describe('Product List Operations', () => {
    it.each(malformedLineItems)('rejects malformed line items: %j', (lineItems) => {
      expect(() => validateLineItems(lineItems)).toThrow(lineItemsError);
      expect(() => getProductsListFromLineItems(lineItems)).toThrow(lineItemsError);
      expect(() => createPropertiesForEcomEvent({ line_items: lineItems })).toThrow(lineItemsError);
    });

    it.each(absentLineItems)('preserves absent line items: %j', (lineItems) => {
      expect(() => validateLineItems(lineItems)).not.toThrow();
      expect(getProductsListFromLineItems(lineItems)).toEqual([]);
      expect(createPropertiesForEcomEvent({ line_items: lineItems }).products).toEqual([]);
    });

    it('accepts arrays of plain objects, including empty objects', () => {
      expect(() => validateLineItems([{}, { id: 1 }])).not.toThrow();
    });

    describe('getProductsListFromLineItems', () => {
      it('should transform line items to products list', () => {
        const lineItems = [
          {
            id: '1',
            product_id: 'prod1',
            sku: 'SKU1',
            title: 'Product 1',
            price: 10.99,
            quantity: 2,
            variant_id: 'var1',
            variant_title: 'Large',
          },
        ];

        const result = getProductsListFromLineItems(lineItems);
        expect(result).toEqual([
          {
            id: '1',
            product_id: 'prod1',
            sku: 'SKU1',
            title: 'Product 1',
            price: 10.99,
            quantity: 2,
            variant: 'var1  Large',
          },
        ]);
      });

      it('should handle empty line items', () => {
        expect(getProductsListFromLineItems([])).toEqual([]);
      });

      it('should handle null line items', () => {
        expect(getProductsListFromLineItems(null)).toEqual([]);
      });

      it('should handle line items with missing fields', () => {
        const lineItems = [
          {
            product_id: 'prod1',
            quantity: 1,
          },
        ];
        const result = getProductsListFromLineItems(lineItems);
        expect(result).toEqual([
          {
            product_id: 'prod1',
            quantity: 1,
            variant: '  ',
          },
        ]);
      });
    });
  });

  describe('Cart Operations', () => {
    describe('checkAndUpdateCartItems', () => {
      const metricMetadata = {
        source: 'SHOPIFY',
        writeKey: 'key',
      };
      const sourceId = 'shopify-tracker-source';
      beforeEach(() => {
        jest.spyOn(RedisDB, 'getVal').mockResolvedValue(null);
        jest.spyOn(RedisDB, 'setVal').mockResolvedValue();
      });

      it('should detect new cart items', async () => {
        const inputEvent = {
          token: 'cart123',
          line_items: [
            {
              id: '1',
              product_id: 'prod1',
            },
          ],
          created_at: new Date(Date.now() - 1000).toISOString(),
          updated_at: new Date().toISOString(),
        };

        const result = await checkAndUpdateCartItems(
          inputEvent,
          null,
          metricMetadata,
          'carts_update',
          sourceId,
        );
        expect(result).toBeTruthy();
      });

      it('scopes cart hash reads and writes to the source ID', async () => {
        const event = { token: 'shared-cart', line_items: [{ id: 1 }] };
        RedisDB.getVal.mockResolvedValue({ itemsHash: 'older-hash' });
        await checkAndUpdateCartItems(event, null, metricMetadata, 'carts_update', sourceId);
        expect(RedisDB.getVal).toHaveBeenCalledWith(`${sourceId}:pixel:shared-cart`);
        expect(RedisDB.setVal).toHaveBeenCalledWith(
          `${sourceId}:pixel:shared-cart`,
          ['itemsHash', getHashLineItems(event)],
        );
      });

      it('does not access Redis for cart updates without a source ID', async () => {
        const event = { token: 'shared-cart', line_items: [{ id: 1 }] };
        await checkAndUpdateCartItems(event, null, { source: 'SHOPIFY' }, 'carts_update');
        expect(RedisDB.getVal).not.toHaveBeenCalled();
        expect(RedisDB.setVal).not.toHaveBeenCalled();
      });

      it('should detect duplicate cart items', async () => {
        const lineItems = [
          {
            id: '1',
            product_id: 'prod1',
          },
        ];

        const oldEvent = {
          token: 'cart123',
          line_items: lineItems,
          created_at: new Date(Date.now() - 2000).toISOString(),
          updated_at: new Date(Date.now() - 1000).toISOString(),
        };

        const inputEvent = {
          token: 'cart123',
          line_items: lineItems,
          created_at: new Date(Date.now() - 1000).toISOString(),
          updated_at: new Date().toISOString(),
        };

        // Mock Redis to return the same hash that will be generated for the input
        const existingHash = getHashLineItems(oldEvent);
        jest.spyOn(RedisDB, 'getVal').mockResolvedValueOnce({
          itemsHash: existingHash,
        });

        const result = await checkAndUpdateCartItems(
          inputEvent,
          null,
          metricMetadata,
          'carts_update',
          sourceId,
        );
        expect(result).toBeFalsy();
      });

      it('should handle Redis errors gracefully', async () => {
        const inputEvent = {
          token: 'cart123',
          line_items: [
            {
              id: '1',
              product_id: 'prod1',
            },
          ],
        };

        jest.spyOn(RedisDB, 'getVal').mockRejectedValueOnce(new Error('Redis error'));
        const result = await checkAndUpdateCartItems(
          inputEvent,
          null,
          metricMetadata,
          'carts_update',
          sourceId,
        );
        expect(result).toBeTruthy();
        expect(stats.increment).toHaveBeenCalledWith('shopify_redis_calls', {
          field: 'all',
          type: 'get',
          source: metricMetadata.source,
          writeKey: metricMetadata.writeKey,
        });
        expect(stats.increment).toHaveBeenCalledWith('shopify_redis_failures', {
          type: 'get',
          source: metricMetadata.source,
          writeKey: metricMetadata.writeKey,
        });
      });
    });

    describe('getHashLineItems', () => {
      it('should generate hash for valid line items', () => {
        const cart = {
          line_items: [
            {
              id: '1',
              product_id: 'prod1',
            },
          ],
        };
        expect(getHashLineItems(cart)).toBeTruthy();
      });

      it('should return EMPTY for cart with no line items', () => {
        const cart = { line_items: [] };
        expect(getHashLineItems(cart)).toBe('EMPTY');
      });

      it('should return EMPTY for invalid cart object', () => {
        expect(getHashLineItems(null)).toBe('EMPTY');
        expect(getHashLineItems({})).toBe('EMPTY');
      });
    });
  });

  describe('User Identification', () => {
    it('reads a cart mapping under the source ID', async () => {
      jest.spyOn(RedisDB, 'getVal').mockResolvedValue({ anonymousId: 'stored-anon' });
      expect(
        await getDataFromRedis('shared-cart', {}, 'Order Paid', 'shopify-source-1'),
      ).toEqual({ anonymousId: 'stored-anon' });
      expect(RedisDB.getVal).toHaveBeenCalledWith('shopify-source-1:pixel:shared-cart');
    });

    it('keeps cart lookups isolated between sources', async () => {
      const event = { event: 'Order Paid', properties: { cart_token: 'shared-cart' } };
      const dataByKey = {
        'shopify-source-1:pixel:shared-cart': { anonymousId: 'first' },
        'shopify-source-2:pixel:shared-cart': { anonymousId: 'second' },
      };
      jest.spyOn(RedisDB, 'getVal').mockImplementation(async (key) => dataByKey[key] ?? null);

      expect(await getAnonymousIdAndSessionId(event, {}, null, 'shopify-source-1')).toEqual({
        anonymousId: 'first',
        sessionId: undefined,
      });
      expect(await getAnonymousIdAndSessionId(event, {}, null, 'shopify-source-2')).toEqual({
        anonymousId: 'second',
        sessionId: undefined,
      });
      expect(RedisDB.getVal.mock.calls).toEqual([
        ['shopify-source-1:pixel:shared-cart'],
        ['shopify-source-2:pixel:shared-cart'],
      ]);
    });

    it('does not read Redis when the cart token is missing', async () => {
      jest.spyOn(RedisDB, 'getVal').mockClear();
      expect(await getDataFromRedis(undefined, {}, 'Order Paid', 'shopify-source-1')).toBeNull();
      expect(RedisDB.getVal).not.toHaveBeenCalled();
    });

    it('does not read cart mappings without a source ID', async () => {
      jest.spyOn(RedisDB, 'getVal').mockClear();
      await getAnonymousIdAndSessionId(
        { event: 'Order Paid', properties: { cart_token: 'shared-cart' } },
        { source: 'SHOPIFY' },
      );
      expect(RedisDB.getVal).not.toHaveBeenCalled();
    });
    describe('getAnonymousIdAndSessionId', () => {
      it('should handle Order Updated event with cart token', async () => {
        const input = {
          event: 'Order Updated',
          properties: {
            cart_token: 'test_token',
          },
        };
        const result = await getAnonymousIdAndSessionId(input, {}, null);
        expect(result).toHaveProperty('anonymousId');
      });

      it('should handle events with note attributes', async () => {
        const input = {
          event: 'Checkout Create',
          properties: {
            note_attributes: [
              { name: 'rudderAnonymousId', value: 'anon123' },
              { name: 'rudderSessionId', value: 'session123' },
            ],
          },
        };
        const result = await getAnonymousIdAndSessionId(input, {}, null);
        expect(result).toEqual({
          anonymousId: 'anon123',
          sessionId: 'session123',
        });
      });
    });
  });

  describe('Email Operations', () => {
    describe('extractEmailFromPayload', () => {
      it('should extract email from customer object', () => {
        const payload = {
          customer: {
            email: 'test@example.com',
          },
        };
        expect(extractEmailFromPayload(payload)).toBe('test@example.com');
      });

      it('should extract email from email field', () => {
        const payload = {
          email: 'test@example.com',
        };
        expect(extractEmailFromPayload(payload)).toBe('test@example.com');
      });

      it('should return undefined when no email is found', () => {
        const payload = {
          customer: {},
        };
        expect(extractEmailFromPayload(payload)).toBeUndefined();
      });
    });
  });

  describe('Cart Token Operations', () => {
    describe('getCartToken', () => {
      it('should extract cart token from properties', () => {
        const event = {
          properties: {
            cart_token: 'test_token',
          },
        };
        expect(getCartToken(event)).toBe('test_token');
      });

      it('should return null when token is not in properties', () => {
        const event = {
          token: 'test_token',
        };
        expect(getCartToken(event)).toBeNull();
      });
    });
  });

  describe('E-commerce Event Properties', () => {
    describe('createPropertiesForEcomEvent', () => {
      it('should create properties for product event', () => {
        const payload = {
          id: 'prod1',
          title: 'Test Product',
          price: '10.99',
          vendor: 'Test Vendor',
        };
        const result = createPropertiesForEcomEvent(payload);
        expect(result).toEqual({
          order_id: 'prod1',
          title: 'Test Product',
          price: '10.99',
          vendor: 'Test Vendor',
          products: [],
        });
      });

      it('should handle missing fields', () => {
        const payload = {
          id: 'prod1',
        };
        const result = createPropertiesForEcomEvent(payload);
        expect(result).toEqual({
          order_id: 'prod1',
          products: [],
        });
      });
    });
  });
});
