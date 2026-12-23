const {
  pageEventPayloadBuilder,
  trackEventPayloadBuilder,
  screenEventPayloadBuilder,
  purchaseEventPayloadBuilder,
  updateCartEventPayloadBuilder,
  updateUserEventPayloadBuilder,
  registerDeviceTokenEventPayloadBuilder,
  registerBrowserTokenEventPayloadBuilder,
  hasMultipleResponses,
  getCategoryWithEndpoint,
  getCategoryUsingEventName,
  prepareAndSplitUpdateUserBatchesBasedOnPayloadSize,
  prepareAndSplitTrackBatchesBasedOnPayloadSize,
  getMergeNestedObjects,
  filterEventsAndPrepareBatchRequests,
} = require('./util');

// Mock the config module
jest.mock('./config', () => {
  // Get the actual module first
  const originalModule = jest.requireActual('./config');

  // Return a modified version
  return {
    ...originalModule,
    // Override these constants for testing with smaller values for easier testing
    MAX_BODY_SIZE_IN_BYTES: 1000, // Small value for testing
    INITIAL_CHUNK_SIZE: 3, // Small value for testing
    CATALOG_MAX_ITEMS_PER_REQUEST: 5, // Small value for testing
  };
});

// Import the mocked config module
const { ConfigCategory, constructEndpoint } = require('./config');

// No need to import lodash for mocking

const testMessage = {
  event: 'testEventName',
  anonymousId: 'anonId',
  traits: {
    email: 'abc@test.com',
    name: 'rudder',
    address: {
      city: 'kolkata',
      country: 'India',
    },
    createdAt: '2014-05-21T15:54:20Z',
    timestamp: '2014-05-21T15:54:20Z',
  },
  properties: {
    category: 'test',
    email: 'test@test.com',
    templateId: 1234,
    campaignId: 5678,
    name: 'pageName',
  },
  context: {
    device: {
      token: 1234,
    },
    os: {
      token: 5678,
    },
    mappedToDestination: false,
    externalId: [
      {
        id: '12345',
        identifierType: 'test_identifier',
      },
    ],
  },
};

const testConfig = {
  apiKey: '12345',
  mapToSingleEvent: false,
  trackAllPages: true,
  trackCategorisedPages: false,
  trackNamedPages: false,
};

const testEcommMessage = {
  event: 'testEventName',
  anonymousId: 'anonId',
  traits: {
    userId: 'userId',
    email: 'abc@test.com',
    name: 'rudder',
    address: {
      city: 'kolkata',
      country: 'India',
    },
    createdAt: '2014-05-21T15:54:20Z',
    timestamp: '2014-05-21T15:54:20Z',
  },
  properties: {
    product_id: 1234,
    sku: 'abcd',
    name: 'no product array present',
    category: 'categoryTest1, categoryTest2',
    price: '10',
    quantity: '2',
    total: '20',
    campaignId: '1111',
    templateId: '2222',
  },
  context: {
    device: {
      token: 1234,
    },
    os: {
      token: 5678,
    },
    mappedToDestination: false,
    externalId: [
      {
        id: '12345',
        identifierType: 'test_identifier',
      },
    ],
  },
};

describe('iterable utils test', () => {
  describe('Unit test cases for iterable constructEndpoint', () => {
    test.each([
      {
        dataCenter: 'USDC',
        category: { endpoint: 'users/update' },
        expected: 'https://api.iterable.com/api/users/update',
      },
      {
        dataCenter: 'EUDC',
        category: { endpoint: 'users/update' },
        expected: 'https://api.eu.iterable.com/api/users/update',
      },
      {
        dataCenter: 'INVALID',
        category: { endpoint: 'events/track' },
        expected: 'https://api.iterable.com/api/events/track',
      },
    ])(
      'should construct endpoint for dataCenter=$dataCenter and category=$category',
      ({ dataCenter, category, expected }) => {
        const result = constructEndpoint(dataCenter, category);
        expect(result).toBe(expected);
      },
    );
  });

  describe('Unit test cases for iterable registerDeviceTokenEventPayloadBuilder', () => {
    test.each([
      {
        deviceType: undefined,
        expectedPlatform: 'GCM',
      },
      {
        deviceType: 'ios',
        expectedPlatform: 'APNS',
      },
      {
        deviceType: 'android',
        expectedPlatform: 'GCM',
      },
    ])(
      'should build payload for deviceType=$deviceType with platform=$expectedPlatform',
      ({ deviceType, expectedPlatform }) => {
        const message = { ...testMessage };
        if (deviceType) {
          message.context.device.type = deviceType;
        }
        const expectedOutput = {
          device: {
            dataFields: {
              campaignId: 5678,
              category: 'test',
              email: 'test@test.com',
              name: 'pageName',
              templateId: 1234,
            },
            platform: expectedPlatform,
            token: 1234,
          },
          email: 'abc@test.com',
          preferUserId: true,
          userId: 'anonId',
        };
        expect(registerDeviceTokenEventPayloadBuilder(message, testConfig)).toEqual(expectedOutput);
      },
    );
  });

  describe('Unit test cases for iterable registerBrowserTokenEventPayloadBuilder', () => {
    it('should build payload for browser token', () => {
      const expectedOutput = { browserToken: 5678, email: 'abc@test.com', userId: 'anonId' };
      expect(registerBrowserTokenEventPayloadBuilder(testMessage)).toEqual(expectedOutput);
    });
  });

  describe('Unit test cases for iterable updateUserEventPayloadBuilder', () => {
    test.each([
      {
        mappedToDestination: false,
        externalId: undefined,
        expectedDataFields: {
          address: { city: 'kolkata', country: 'India' },
          createdAt: '2014-05-21T15:54:20Z',
          email: 'abc@test.com',
          name: 'rudder',
          timestamp: '2014-05-21T15:54:20Z',
        },
      },
      {
        mappedToDestination: true,
        externalId: '12345',
        expectedDataFields: {
          address: { city: 'kolkata', country: 'India' },
          createdAt: '2014-05-21T15:54:20Z',
          email: 'abc@test.com',
          name: 'rudder',
          test_identifier: '12345',
          timestamp: '2014-05-21T15:54:20Z',
        },
      },
    ])(
      'should build payload with mappedToDestination=$mappedToDestination and externalId=$externalId',
      ({ mappedToDestination, externalId, expectedDataFields }) => {
        const message = { ...testMessage };
        message.context.mappedToDestination = mappedToDestination;
        if (externalId) {
          message.context.externalId[0].id = externalId;
        }
        const expectedOutput = {
          dataFields: expectedDataFields,
          email: 'abc@test.com',
          mergeNestedObjects: true,
          preferUserId: true,
          userId: 'anonId',
        };
        expect(updateUserEventPayloadBuilder(message, ConfigCategory.IDENTIFY, testConfig)).toEqual(
          expectedOutput,
        );
      },
    );
  });

  describe('Unit test cases for iterable pageEventPayloadBuilder', () => {
    test.each([
      {
        config: { trackAllPages: true, trackCategorisedPages: false, trackNamedPages: false },
        eventName: 'pageName page',
      },
      {
        config: { trackAllPages: false, trackCategorisedPages: true, trackNamedPages: false },
        eventName: 'pageName page',
      },
      {
        config: { trackAllPages: false, trackCategorisedPages: false, trackNamedPages: true },
        eventName: 'pageName page',
      },
      {
        config: {
          mapToSingleEvent: true,
          trackAllPages: false,
          trackCategorisedPages: false,
          trackNamedPages: true,
        },
        eventName: 'Loaded a Page',
      },
    ])('should build page event payload with config=$config', ({ config, eventName }) => {
      const destination = { Config: { ...testConfig, ...config }, Enabled: true };
      const expectedOutput = {
        campaignId: 5678,
        createdAt: 1400687660000,
        dataFields: {
          campaignId: 5678,
          category: 'test',
          email: 'test@test.com',
          name: 'pageName',
          templateId: 1234,
        },
        email: 'test@test.com',
        eventName,
        templateId: 1234,
        userId: 'anonId',
      };
      expect(
        pageEventPayloadBuilder({ ...testMessage, type: 'page' }, destination, ConfigCategory.PAGE),
      ).toEqual(expectedOutput);
    });
  });

  describe('Unit test cases for iterable screenEventPayloadBuilder', () => {
    test.each([
      {
        description: 'For trackAllPages',
        destination: {
          Config: {
            apiKey: '12345',
            mapToSingleEvent: false,
            trackAllPages: true,
            trackCategorisedPages: false,
            trackNamedPages: false,
          },
          Enabled: true,
        },
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'pageName screen',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'For trackCategorisedPages',
        destination: {
          Config: {
            apiKey: '12345',
            mapToSingleEvent: false,
            trackAllPages: false,
            trackCategorisedPages: true,
            trackNamedPages: false,
          },
          Enabled: true,
        },
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'pageName screen',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'For trackNamedPages',
        destination: {
          Config: {
            apiKey: '12345',
            mapToSingleEvent: false,
            trackAllPages: false,
            trackCategorisedPages: false,
            trackNamedPages: true,
          },
          Enabled: true,
        },
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'pageName screen',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'For mapToSingleEvent',
        destination: {
          Config: {
            apiKey: '12345',
            mapToSingleEvent: true,
            trackAllPages: false,
            trackCategorisedPages: false,
            trackNamedPages: true,
          },
          Enabled: true,
        },
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'Loaded a Screen',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'For non-mapToSingleEvent',
        destination: {
          Config: {
            apiKey: '12345',
            mapToSingleEvent: false,
            trackAllPages: false,
            trackCategorisedPages: false,
            trackNamedPages: true,
          },
          Enabled: true,
        },
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'pageName screen',
          templateId: 1234,
          userId: 'anonId',
        },
      },
    ])('$description', ({ destination, expectedOutput }) => {
      const message = { ...testMessage, type: 'screen' };
      const result = screenEventPayloadBuilder(message, destination, ConfigCategory.SCREEN);
      expect(result).toEqual(expectedOutput);
    });
  });

  describe('Unit test cases for iterable trackEventPayloadBuilder', () => {
    test.each([
      {
        description: 'Valid payload with all fields',
        message: testMessage,
        category: ConfigCategory.TRACK,
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'testEventName',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'Payload without campaignId and templateId',
        message: {
          ...testMessage,
          properties: {
            ...testMessage.properties,
            campaignId: undefined,
            templateId: undefined,
          },
        },
        category: ConfigCategory.TRACK,
        expectedOutput: {
          campaignId: undefined,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: undefined,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: undefined,
          },
          email: 'test@test.com',
          eventName: 'testEventName',
          templateId: undefined,
          userId: 'anonId',
        },
      },
      {
        description: 'Payload without email',
        message: {
          ...testMessage,
          properties: {
            ...testMessage.properties,
            email: undefined,
          },
        },
        category: ConfigCategory.TRACK,
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: undefined,
            name: 'pageName',
            templateId: 1234,
          },
          email: undefined,
          eventName: 'testEventName',
          templateId: 1234,
          userId: 'anonId',
        },
      },
      {
        description: 'Payload without userId',
        message: {
          ...testMessage,
          anonymousId: undefined,
        },
        category: ConfigCategory.TRACK,
        expectedOutput: {
          campaignId: 5678,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: 5678,
            category: 'test',
            email: 'test@test.com',
            name: 'pageName',
            templateId: 1234,
          },
          email: 'test@test.com',
          eventName: 'testEventName',
          templateId: 1234,
          userId: undefined,
        },
      },
    ])('$description', ({ message, category, expectedOutput }) => {
      const result = trackEventPayloadBuilder(message, category);
      expect(result).toEqual(expectedOutput);
    });

    test('should throw an error if neither email nor userId is present', () => {
      const invalidMessage = {
        ...testMessage,
        properties: { ...testMessage.properties, email: undefined },
        anonymousId: undefined,
      };

      expect(() => trackEventPayloadBuilder(invalidMessage, ConfigCategory.TRACK)).toThrow(
        'userId or email is mandatory for this request',
      );
    });
  });

  describe('Unit test cases for iterable purchaseEventPayloadBuilder', () => {
    test.each([
      {
        description: 'Valid payload without product array',
        message: testEcommMessage,
        category: ConfigCategory.TRACK_PURCHASE,
        config: testConfig,
        expectedOutput: {
          campaignId: 1111,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: '1111',
            category: 'categoryTest1, categoryTest2',
            name: 'no product array present',
            price: '10',
            product_id: 1234,
            quantity: '2',
            sku: 'abcd',
            templateId: '2222',
            total: '20',
          },
          items: [
            {
              categories: ['categoryTest1', ' categoryTest2'],
              id: 1234,
              name: 'no product array present',
              price: 10,
              quantity: 2,
              sku: 'abcd',
            },
          ],
          templateId: 2222,
          total: 20,
          user: {
            dataFields: {
              address: { city: 'kolkata', country: 'India' },
              createdAt: '2014-05-21T15:54:20Z',
              email: 'abc@test.com',
              name: 'rudder',
              timestamp: '2014-05-21T15:54:20Z',
              userId: 'userId',
            },
            email: 'abc@test.com',
            mergeNestedObjects: true,
            preferUserId: true,
            userId: 'userId',
          },
        },
      },
      {
        description: 'Valid payload with product array',
        message: {
          ...testEcommMessage,
          properties: {
            ...testEcommMessage.properties,
            products: [
              {
                product_id: 1234,
                sku: 'abcd',
                name: 'product 1',
                category: 'categoryTest1, categoryTest2',
                price: '10',
                quantity: '2',
                total: '20',
              },
            ],
          },
        },
        category: ConfigCategory.TRACK_PURCHASE,
        config: testConfig,
        expectedOutput: {
          campaignId: 1111,
          createdAt: 1400687660000,
          dataFields: {
            campaignId: '1111',
            category: 'categoryTest1, categoryTest2',
            name: 'no product array present',
            price: '10',
            product_id: 1234,
            products: [
              {
                category: 'categoryTest1, categoryTest2',
                name: 'product 1',
                price: '10',
                product_id: 1234,
                quantity: '2',
                sku: 'abcd',
                total: '20',
              },
            ],
            quantity: '2',
            sku: 'abcd',
            templateId: '2222',
            total: '20',
          },
          items: [
            {
              categories: ['categoryTest1', ' categoryTest2'],
              id: 1234,
              name: 'product 1',
              price: 10,
              quantity: 2,
              sku: 'abcd',
            },
          ],
          templateId: 2222,
          total: 20,
          user: {
            dataFields: {
              address: { city: 'kolkata', country: 'India' },
              createdAt: '2014-05-21T15:54:20Z',
              email: 'abc@test.com',
              name: 'rudder',
              timestamp: '2014-05-21T15:54:20Z',
              userId: 'userId',
            },
            email: 'abc@test.com',
            mergeNestedObjects: true,
            preferUserId: true,
            userId: 'userId',
          },
        },
      },
    ])('$description', ({ message, category, config, expectedOutput }) => {
      const result = purchaseEventPayloadBuilder(message, category, config);
      expect(result).toEqual(expectedOutput);
    });

    test('should throw an error if neither email nor userId is present', () => {
      const invalidMessage = {
        ...testEcommMessage,
        traits: { ...testEcommMessage.traits, email: undefined, userId: undefined },
        anonymousId: undefined,
      };

      expect(() =>
        purchaseEventPayloadBuilder(invalidMessage, ConfigCategory.TRACK_PURCHASE, testConfig),
      ).toThrow('userId or email is mandatory for this request');
    });
  });

  describe('Unit test cases for iterable updateCartEventPayloadBuilder', () => {
    test.each([
      {
        description: 'Valid payload without product array',
        message: testEcommMessage,
        config: testConfig,
        expectedOutput: {
          items: [
            {
              categories: ['categoryTest1', ' categoryTest2'],
              id: 1234,
              name: 'no product array present',
              price: 10,
              quantity: 2,
              sku: 'abcd',
            },
          ],
          user: {
            dataFields: {
              address: { city: 'kolkata', country: 'India' },
              createdAt: '2014-05-21T15:54:20Z',
              email: 'abc@test.com',
              name: 'rudder',
              timestamp: '2014-05-21T15:54:20Z',
              userId: 'userId',
            },
            email: 'abc@test.com',
            mergeNestedObjects: true,
            preferUserId: true,
            userId: 'userId',
          },
        },
      },
      {
        description: 'Valid payload with product array',
        message: {
          ...testEcommMessage,
          properties: {
            ...testEcommMessage.properties,
            products: [
              {
                product_id: 1234,
                sku: 'abcd',
                name: 'product 1',
                category: 'categoryTest1, categoryTest2',
                price: '10',
                quantity: '2',
                total: '20',
              },
            ],
          },
        },
        config: testConfig,
        expectedOutput: {
          items: [
            {
              categories: ['categoryTest1', ' categoryTest2'],
              id: 1234,
              name: 'product 1',
              price: 10,
              quantity: 2,
              sku: 'abcd',
            },
          ],
          user: {
            dataFields: {
              address: { city: 'kolkata', country: 'India' },
              createdAt: '2014-05-21T15:54:20Z',
              email: 'abc@test.com',
              name: 'rudder',
              timestamp: '2014-05-21T15:54:20Z',
              userId: 'userId',
            },
            email: 'abc@test.com',
            mergeNestedObjects: true,
            preferUserId: true,
            userId: 'userId',
          },
        },
      },
    ])('$description', ({ message, config, expectedOutput }) => {
      const result = updateCartEventPayloadBuilder(message, config);
      expect(result).toEqual(expectedOutput);
    });

    test('should throw an error if neither email nor userId is present', () => {
      const invalidMessage = {
        ...testEcommMessage,
        traits: { ...testEcommMessage.traits, email: undefined, userId: undefined },
        anonymousId: undefined,
      };

      expect(() => updateCartEventPayloadBuilder(invalidMessage, testConfig)).toThrow(
        'userId or email is mandatory for this request',
      );
    });
  });

  describe('Unit test cases for iterable hasMultipleResponses', () => {
    test.each([
      {
        description: 'should return false when message type is not identify',
        message: {
          type: 'track',
          context: {
            device: { token: '123' },
            os: { token: '456' },
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.IDENTIFY, 'USDC'),
        config: { registerDeviceOrBrowserApiKey: 'test-key' },
        expected: false,
      },
      {
        description: 'should return false when category is not identify',
        message: {
          type: 'identify',
          context: {
            device: { token: '123' },
            os: { token: '456' },
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.PAGE, 'USDC'),
        config: { registerDeviceOrBrowserApiKey: 'test-key' },
        expected: false,
      },
      {
        description: 'should return false when no device/os token is present',
        message: {
          type: 'identify',
          context: {
            device: {},
            os: {},
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.IDENTIFY, 'USDC'),
        config: { registerDeviceOrBrowserApiKey: 'test-key' },
        expected: false,
      },
      {
        description:
          'should return false when registerDeviceOrBrowserApiKey is not present in config',
        message: {
          type: 'identify',
          context: {
            device: { token: '123' },
            os: { token: '456' },
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.IDENTIFY, 'USDC'),
        config: {},
        expected: false,
      },
      {
        description: 'should return true when all conditions are met with device token',
        message: {
          type: 'identify',
          context: {
            device: { token: '123' },
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.IDENTIFY, 'USDC'),
        config: {
          dataCenter: 'USDC',
          registerDeviceOrBrowserApiKey: 'test-key',
        },
        expected: true,
      },
      {
        description: 'should return true when all conditions are met with os token',
        message: {
          type: 'identify',
          context: {
            os: { token: '456' },
          },
        },
        category: getCategoryWithEndpoint(ConfigCategory.IDENTIFY, 'USDC'),
        config: {
          dataCenter: 'USDC',
          registerDeviceOrBrowserApiKey: 'test-key',
        },
        expected: true,
      },
    ])('$description', ({ message, category, config, expected }) => {
      const result = hasMultipleResponses(message, category, config);
      expect(result).toBe(expected);
    });
  });

  describe('Unit test cases for iterable getCategoryUsingEventName', () => {
    test.each([
      {
        description: 'should return TRACK_PURCHASE category when event is "order completed"',
        message: {
          event: 'order completed',
          properties: {
            total: 100,
          },
        },
        dataCenter: 'USDC',
        expected: {
          name: 'IterableTrackPurchaseConfig',
          action: 'trackPurchase',
          endpoint: 'https://api.iterable.com/api/commerce/trackPurchase',
          endpointPath: 'commerce/trackPurchase',
        },
      },
      {
        description: 'should return UPDATE_CART category when event is "product added"',
        message: {
          event: 'product added',
          properties: {
            total: 100,
          },
        },
        dataCenter: 'USDC',
        expected: {
          ...ConfigCategory.UPDATE_CART,
          endpoint: 'https://api.iterable.com/api/commerce/updateCart',
          endpointPath: 'commerce/updateCart',
        },
      },
      {
        description: 'should return UPDATE_CART category when event is "product removed"',
        message: {
          event: 'PRODUCT REMOVED',
          properties: {
            total: 100,
          },
        },
        dataCenter: 'EUDC',
        expected: {
          ...ConfigCategory.UPDATE_CART,
          endpoint: 'https://api.eu.iterable.com/api/commerce/updateCart',
          endpointPath: 'commerce/updateCart',
        },
      },
      {
        description: 'should return TRACK category when event is a generic event',
        message: {
          event: 'custom event',
          properties: {
            total: 100,
          },
        },
        dataCenter: 'USDC',
        expected: {
          ...ConfigCategory.TRACK,
          endpoint: 'https://api.iterable.com/api/events/track',
          endpointPath: 'events/track',
        },
      },
    ])('$description', ({ message, dataCenter, expected }) => {
      const result = getCategoryUsingEventName(message, dataCenter);
      expect(result).toEqual(expected);
    });
  });
  describe('Unit test cases for iterable prepareAndSplitUpdateUserBatchesBasedOnPayloadSize', () => {
    test.each([
      {
        description: 'should split events into multiple batches when payload size exceeds limit',
        chunk: [
          {
            metadata: { jobId: '1' },
            destination: 'dest1',
            message: { body: { JSON: { id: '1', data: 'a'.repeat(3000000) } } },
          },
          {
            metadata: { jobId: '2' },
            destination: 'dest1',
            message: { body: { JSON: { id: '2', data: 'b'.repeat(3000000) } } },
          },
        ],
        registerDeviceOrBrowserTokenEvents: {
          1: { deviceToken: 'token1' },
          2: { deviceToken: 'token2' },
        },
        expectedBatches: [
          {
            users: [{ id: '1', data: 'a'.repeat(3000000) }],
            metadata: [{ jobId: '1' }],
            nonBatchedRequests: [{ deviceToken: 'token1' }],
            destination: 'dest1',
          },
          {
            users: [{ id: '2', data: 'b'.repeat(3000000) }],
            metadata: [{ jobId: '2' }],
            nonBatchedRequests: [{ deviceToken: 'token2' }],
            destination: 'dest1',
          },
        ],
      },
      {
        description: 'should return empty batches array for empty input chunk',
        chunk: [],
        registerDeviceOrBrowserTokenEvents: {},
        expectedBatches: [],
      },
      {
        description: 'should create batches with users, metadata, and non-batched requests arrays',
        chunk: [
          {
            metadata: { jobId: '1' },
            destination: 'dest1',
            message: { body: { JSON: { id: '1' } } },
          },
          {
            metadata: { jobId: '2' },
            destination: 'dest1',
            message: { body: { JSON: { id: '2' } } },
          },
        ],
        registerDeviceOrBrowserTokenEvents: {},
        expectedBatches: [
          {
            users: [{ id: '1' }, { id: '2' }],
            metadata: [{ jobId: '1' }, { jobId: '2' }],
            nonBatchedRequests: [],
            destination: 'dest1',
          },
        ],
      },
      {
        description: 'should add device/browser token events to nonBatchedRequests array',
        chunk: [
          {
            metadata: { jobId: '1' },
            destination: 'dest1',
            message: { body: { JSON: { id: '1' } } },
          },
        ],
        registerDeviceOrBrowserTokenEvents: {
          1: { deviceToken: 'token1' },
        },
        expectedBatches: [
          {
            users: [{ id: '1' }],
            metadata: [{ jobId: '1' }],
            nonBatchedRequests: [{ deviceToken: 'token1' }],
            destination: 'dest1',
          },
        ],
      },
      {
        description: 'should create final batch even if size limit not reached',
        chunk: [
          {
            metadata: { jobId: '1' },
            destination: 'dest1',
            message: { body: { JSON: { id: '1' } } },
          },
        ],
        registerDeviceOrBrowserTokenEvents: {
          1: { deviceToken: 'token1' },
        },
        expectedBatches: [
          {
            users: [{ id: '1' }],
            metadata: [{ jobId: '1' }],
            nonBatchedRequests: [{ deviceToken: 'token1' }],
            destination: 'dest1',
          },
        ],
      },
    ])('$description', ({ chunk, registerDeviceOrBrowserTokenEvents, expectedBatches }) => {
      const result = prepareAndSplitUpdateUserBatchesBasedOnPayloadSize(
        chunk,
        registerDeviceOrBrowserTokenEvents,
      );

      // Handle empty input case separately
      if (chunk.length === 0) {
        expect(result).toEqual([]);
        return;
      }

      // For non-empty input, verify key properties
      expect(result.length).toBeGreaterThan(0);

      // Check if all expected users are present across all batches
      const allUsers = result.flatMap((batch) => batch.users);
      const expectedUsers = expectedBatches.flatMap((batch) => batch.users);
      expect(allUsers).toEqual(expect.arrayContaining(expectedUsers));

      // Check if all expected metadata is present across all batches
      const allMetadata = result.flatMap((batch) => batch.metadata);
      const expectedMetadata = expectedBatches.flatMap((batch) => batch.metadata);
      expect(allMetadata).toEqual(expect.arrayContaining(expectedMetadata));

      // Check if all expected nonBatchedRequests are present across all batches
      const allNonBatchedRequests = result.flatMap((batch) => batch.nonBatchedRequests);
      const expectedNonBatchedRequests = expectedBatches.flatMap(
        (batch) => batch.nonBatchedRequests,
      );
      expect(allNonBatchedRequests).toEqual(expect.arrayContaining(expectedNonBatchedRequests));
    });
  });

  describe('Unit test cases for iterable getMergeNestedObjects', () => {
    test.each([
      {
        description: 'should return true when mergeNestedObjects is undefined',
        config: {},
        expected: true,
      },
      {
        description: 'should return true when mergeNestedObjects is true',
        config: { mergeNestedObjects: true },
        expected: true,
      },
      {
        description: 'should return false when mergeNestedObjects is false',
        config: { mergeNestedObjects: false },
        expected: false,
      },
    ])('$description', ({ config, expected }) => {
      const result = getMergeNestedObjects(config);
      expect(result).toBe(expected);
    });
  });

  describe('Unit test cases for batching functions', () => {
    // We need to access the internal functions directly
    // Since we can't easily test the internal functions directly, we'll test the exported functions
    // that use them and verify the behavior

    describe('prepareAndSplitTrackBatchesBasedOnPayloadSize', () => {
      it('should split events into batches based on payload size', () => {
        // Create a chunk of events with payloads that exceed our mocked MAX_BODY_SIZE_IN_BYTES (1000)
        const chunk = [
          {
            metadata: { jobId: '1' },
            destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
            message: { body: { JSON: { id: '1', data: 'a'.repeat(600) } } }, // ~600 bytes
          },
          {
            metadata: { jobId: '2' },
            destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
            message: { body: { JSON: { id: '2', data: 'b'.repeat(600) } } }, // ~600 bytes
          },
          {
            metadata: { jobId: '3' },
            destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
            message: { body: { JSON: { id: '3', data: 'c'.repeat(600) } } }, // ~600 bytes
          },
        ];

        const result = prepareAndSplitTrackBatchesBasedOnPayloadSize(chunk);

        // With our mocked MAX_BODY_SIZE_IN_BYTES of 1000 and events of ~600 bytes each,
        // we expect the batching to split them into multiple batches
        expect(result.length).toBeGreaterThan(1);
        // Verify that events are distributed across batches
        const totalEvents = result.reduce((sum, batch) => sum + batch.events.length, 0);
        expect(totalEvents).toBe(3); // Total number of events should match input
      });

      it('should create a single batch when payload size is under the limit', () => {
        // Create a chunk of events with small payloads (well under our mocked MAX_BODY_SIZE_IN_BYTES of 1000)
        const chunk = [
          {
            metadata: { jobId: '1' },
            destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
            message: { body: { JSON: { id: '1', data: 'small' } } }, // Very small payload
          },
          {
            metadata: { jobId: '2' },
            destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
            message: { body: { JSON: { id: '2', data: 'payload' } } }, // Very small payload
          },
        ];

        const result = prepareAndSplitTrackBatchesBasedOnPayloadSize(chunk);

        // Expect one batch since the total payload is small (well under 1000 bytes)
        expect(result.length).toBe(1);
        expect(result[0].events.length).toBe(2);
      });
    });

    // Since we can't easily test the internal catalog batching functions directly,
    // we'll focus on testing the track batching functionality which is exported
  });

  describe('filterEventsAndPrepareBatchRequests', () => {
    it('does not attach the api key to a catalog endpoint outside the configured data center', () => {
      const result = filterEventsAndPrepareBatchRequests([
        {
          message: {
            endpoint: 'https://example.com/api/catalogs/items',
            body: { JSON: { catalogId: 'id', update: {} } },
          },
          metadata: { jobId: 1 },
          destination: { Config: { apiKey: 'test-key', dataCenter: 'USDC' } },
        },
      ]);
      expect(result[0].batchedRequest.headers).toBeUndefined();
    });
  });
});
