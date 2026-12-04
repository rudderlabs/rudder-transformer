const sha256 = require('sha256');

jest.mock('../../../adapters/network', () => ({
  httpPOST: jest.fn(),
}));

const { httpPOST } = require('../../../adapters/network');
const {
  getClickConversionPayloadAndEndpoint,
  buildAndGetAddress,
  getExisitingUserIdentifier,
  getConsentsDataFromIntegrationObj,
  getCallConversionPayload,
  getAddConversionPayload,
  getConversionActionIds,
} = require('./utils');
const {
  CLICK_CONVERSION_ENDPOINT_PATH,
  CALL_CONVERSION_ENDPOINT_PATH,
  STORE_SALES_ITEM_ATTRIBUTION_FLAG,
  GAOC_EMAIL_NORMALIZATION_FLAG,
} = require('./config');

const API_VERSION = 'v25';

const originalEmailNormalizationFlag = process.env[GAOC_EMAIL_NORMALIZATION_FLAG];
const setEmailNormalizationFlag = (value) => {
  if (value === undefined) delete process.env[GAOC_EMAIL_NORMALIZATION_FLAG];
  else process.env[GAOC_EMAIL_NORMALIZATION_FLAG] = value;
};
afterEach(() => setEmailNormalizationFlag(originalEmailNormalizationFlag));

const getTestMessage = () => {
  let message = {
    event: 'testEventName',
    anonymousId: 'anonId',
    traits: {
      email: 'abc@test.com',
      firstname: 'rudder',
      lastname: 'stack',
      phone: 'dummy phone',
      address: {
        city: 'kolkata',
        country: 'India',
        state: 'WB',
        street: 'T.N.G Road',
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
      countryCode: 'IN',
      zipCode: '700114',
      conversionDateTime: '2022-01-01 12:32:45-08:00',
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
  return message;
};

let userIdentifierInfo = {
  email: 'testEmail',
  phone: 'testPhone',
  address: {
    city: 'kolkata',
    country_code: 'IN',
    hashed_first_name: '37d80f43f43cd48f2e363a2d1f2aee343d7ba0a12a6227ee17b4ef3ede78c204',
    hashed_last_name: '6ee08e6eb3bc6f45bc99fcd39fcc479286a1beb0c04d39f204c61762378075d6',
    postal_code: '700114',
  },
};

let config = {
  customerId: '962-581-2972',
  subAccount: false,
  eventsToOfflineConversionsTypeMapping: [
    {
      from: 'Sign up completed',
      to: 'click',
    },
    {
      from: 'Download',
      to: 'call',
    },
    {
      from: 'Promotion Clicked',
      to: 'click',
    },
    {
      from: 'Product Searched',
      to: 'call',
    },
  ],
  eventsToConversionsNamesMapping: [
    {
      from: 'Sign up completed',
      to: 'Sign-up - click',
    },
    {
      from: 'Download',
      to: 'Page view',
    },
    {
      from: 'Promotion Clicked',
      to: 'Sign-up - click',
    },
    {
      from: 'Product Searched',
      to: 'search',
    },
  ],
  customVariables: [
    {
      from: 'value',
      to: 'revenue',
    },
    {
      from: 'total',
      to: 'cost',
    },
  ],
  UserIdentifierSource: 'THIRD_PARTY',
  conversionEnvironment: 'WEB',
  hashUserIdentifier: true,
  defaultUserIdentifier: 'email',
  validateOnly: false,
  rudderAccountId: '2EOknn1JNH7WK1MfNku4fGYKkRK',
};

describe('buildAndGetAddress util tests', () => {
  it('hashUserIdentifier as true', () => {
    let expectedOutput = {
      city: 'kolkata',
      country_code: 'IN',
      hashed_first_name: '37d80f43f43cd48f2e363a2d1f2aee343d7ba0a12a6227ee17b4ef3ede78c204',
      hashed_last_name: '6ee08e6eb3bc6f45bc99fcd39fcc479286a1beb0c04d39f204c61762378075d6',
      postal_code: '700114',
    };
    expect(buildAndGetAddress(getTestMessage(), true)).toEqual(expectedOutput);
  });
  it('hashUserIdentifier as false', () => {
    let expectedOutput = {
      city: 'kolkata',
      country_code: 'IN',
      hashed_first_name: 'rudder',
      hashed_last_name: 'stack',
      postal_code: '700114',
    };
    expect(buildAndGetAddress(getTestMessage(), false)).toEqual(expectedOutput);
  });
});

describe('getExisitingUserIdentifier util tests', () => {
  it('getExisitingUserIdentifier when default identifier is email and phone is present', () => {
    expect(getExisitingUserIdentifier(userIdentifierInfo, 'email')).toEqual('phone');
  });

  it('getExisitingUserIdentifier when default identifier is email and phone is absent', () => {
    let fittingPayload = { ...userIdentifierInfo };
    fittingPayload.phone = undefined;
    expect(getExisitingUserIdentifier(fittingPayload, 'email')).toEqual('address');
  });
  it('getExisitingUserIdentifier when default identifier is phone', () => {
    expect(getExisitingUserIdentifier(userIdentifierInfo, 'phone')).toEqual('email');
  });
});

describe('getClickConversionPayloadAndEndpoint util tests', () => {
  it('getClickConversionPayloadAndEndpoint flow check when default field identifier is present', () => {
    let expectedOutput = {
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadClickConversions`,
        path: CLICK_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            conversionDateTime: '2022-01-01 12:32:45-08:00',
            conversionEnvironment: 'WEB',
            consent: {
              adPersonalization: 'UNSPECIFIED',
              adUserData: 'UNSPECIFIED',
            },
            userIdentifiers: [
              {
                hashedEmail: 'fa922cb41ff930664d4c9ced3c472ce7ecf29a0f8248b7018456e990177fff75',
                userIdentifierSource: 'THIRD_PARTY',
              },
            ],
          },
        ],
      },
    };
    expect(getClickConversionPayloadAndEndpoint(getTestMessage(), config, '9625812972')).toEqual(
      expectedOutput,
    );
  });

  it('getClickConversionPayloadAndEndpoint flow check when default field identifier is absent', () => {
    let fittingPayload = { ...getTestMessage() };
    delete fittingPayload.traits.email;
    delete fittingPayload.properties.email;
    let expectedOutput = {
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadClickConversions`,
        path: CLICK_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            conversionDateTime: '2022-01-01 12:32:45-08:00',
            consent: {
              adPersonalization: 'UNSPECIFIED',
              adUserData: 'UNSPECIFIED',
            },
            conversionEnvironment: 'WEB',
            userIdentifiers: [
              {
                hashedPhoneNumber:
                  '2e0da1dbea5e4dc3ef73fde4de9329dd19f9030b384c169ff776002f45fd9a32',
                userIdentifierSource: 'THIRD_PARTY',
              },
            ],
          },
        ],
      },
    };
    expect(getClickConversionPayloadAndEndpoint(fittingPayload, config, '9625812972')).toEqual(
      expectedOutput,
    );
  });

  it('getClickConversionPayloadAndEndpoint flow check when both email and phone are absent', () => {
    let fittingPayload = { ...getTestMessage() };
    delete fittingPayload.traits.email;
    delete fittingPayload.traits.phone;
    delete fittingPayload.properties.email;

    expect(() =>
      getClickConversionPayloadAndEndpoint(fittingPayload, config, '9625812972'),
    ).toThrow(
      'Either an email address or a phone number is required for user identification when none of gclid, wbraid, or gbraid is provided.',
    );
  });

  it('finaliseConsent', () => {
    let fittingPayload = { ...getTestMessage() };
    fittingPayload.properties.products = [
      {
        product_id: 1234,
        sku: 'abcd',
        name: 'no product array present',
        category: 'categoryTest1, categoryTest2',
        price: '10',
        quantity: '2',
        total: '20',
      },
    ];
    let expectedOutput = {
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadClickConversions`,
        path: CLICK_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            cartData: { items: [{ productId: 1234, quantity: 2, unitPrice: 10 }] },
            conversionDateTime: '2022-01-01 12:32:45-08:00',
            conversionEnvironment: 'WEB',
            consent: {
              adPersonalization: 'UNSPECIFIED',
              adUserData: 'UNSPECIFIED',
            },
            userIdentifiers: [
              {
                hashedEmail: 'fa922cb41ff930664d4c9ced3c472ce7ecf29a0f8248b7018456e990177fff75',
                userIdentifierSource: 'THIRD_PARTY',
              },
            ],
          },
        ],
      },
    };
    expect(getClickConversionPayloadAndEndpoint(fittingPayload, config, '9625812972')).toEqual(
      expectedOutput,
    );
  });
});

describe('workspace-gated email hashing', () => {
  const workspaceId = 'workspace-enabled';
  const emailCases = [
    {
      name: 'matching Gmail dots and alias',
      email: ' Jane.Doe+ads@GMail.com ',
      flag: workspaceId,
      currentWorkspaceId: workspaceId,
      expected: sha256('janedoe@gmail.com'),
    },
    {
      name: 'matching googlemail.com alias',
      email: ' J.D+ads@GoogleMail.com ',
      flag: workspaceId,
      currentWorkspaceId: workspaceId,
      expected: sha256('jd@googlemail.com'),
    },
    {
      name: 'non-Gmail dots and alias remain intact',
      email: ' Jane.Doe+ads@Example.COM ',
      flag: workspaceId,
      currentWorkspaceId: workspaceId,
      expected: sha256('jane.doe+ads@example.com'),
    },
    {
      name: 'comma-separated matching workspace',
      email: ' Jane.Doe+ads@GMail.com ',
      flag: `other, ${workspaceId} `,
      currentWorkspaceId: workspaceId,
      expected: sha256('janedoe@gmail.com'),
    },
    {
      name: 'ALL with workspace metadata',
      email: ' Jane.Doe+ads@GMail.com ',
      flag: 'ALL',
      currentWorkspaceId: workspaceId,
      expected: sha256('janedoe@gmail.com'),
    },
    ...[
      ['unset flag', undefined, workspaceId],
      ['nonmatching workspace', 'other', workspaceId],
      ['missing workspace metadata with ALL', 'ALL', undefined],
      ['blank workspace metadata with ALL', 'ALL', '  '],
    ].map(([name, flag, currentWorkspaceId]) => ({
      name,
      email: ' Jane.Doe+ads@GMail.com ',
      flag,
      currentWorkspaceId,
      expected: sha256('Jane.Doe+ads@GMail.com'),
    })),
  ];

  it.each(emailCases)(
    'hashes click email for $name',
    ({ email, flag, currentWorkspaceId, expected }) => {
      setEmailNormalizationFlag(flag);

      const message = getTestMessage();
      message.properties.email = email;
      message.traits.email = email;
      const result = getClickConversionPayloadAndEndpoint(
        message,
        config,
        '9625812972',
        {},
        'customers/9625812972/conversionActions/1',
        [],
        currentWorkspaceId,
      );
      expect(result.payload.conversions[0].userIdentifiers[0].hashedEmail).toBe(expected);
    },
  );

  it.each(emailCases)(
    'hashes store email for $name',
    ({ email, flag, currentWorkspaceId, expected }) => {
      setEmailNormalizationFlag(flag);

      const message = {
        timestamp: '2022-01-01T12:32:45Z',
        properties: { revenue: 100, currency: 'USD' },
        traits: { email },
      };
      const result = getAddConversionPayload(
        message,
        config,
        {},
        'customers/9625812972/conversionActions/1',
        currentWorkspaceId,
      );
      expect(result.operations.create.userIdentifiers[0].hashedEmail).toBe(expected);
    },
  );

  it('passes through raw click and store emails when hashing is disabled', () => {
    setEmailNormalizationFlag(workspaceId);
    const email = ' Jane.Doe+ads@GMail.com ';
    const noHashConfig = { ...config, hashUserIdentifier: false };
    const clickMessage = getTestMessage();
    clickMessage.traits.email = email;
    clickMessage.properties.email = email;
    const click = getClickConversionPayloadAndEndpoint(
      clickMessage,
      noHashConfig,
      '9625812972',
      {},
      'customers/9625812972/conversionActions/1',
      [],
      workspaceId,
    );
    const store = getAddConversionPayload(
      {
        timestamp: '2022-01-01T12:32:45Z',
        properties: { revenue: 100, currency: 'USD' },
        traits: { email },
      },
      noHashConfig,
      {},
      'customers/9625812972/conversionActions/1',
      workspaceId,
    );
    expect(click.payload.conversions[0].userIdentifiers[0].hashedEmail).toBe(email);
    expect(store.operations.create.userIdentifiers[0].hashedEmail).toBe(email);
  });
});

describe('getConsentsDataFromIntegrationObj', () => {
  it('should return an empty object when conversionType is "store"', () => {
    const message = {};
    const result = getConsentsDataFromIntegrationObj(message);
    expect(result).toEqual({});
  });
  it('should return the consent object when conversion type is call', () => {
    const message = {
      integrations: {
        GOOGLE_ADWORDS_OFFLINE_CONVERSIONS: {
          consents: {
            adUserData: 'GRANTED',
            adPersonalization: 'DENIED',
          },
        },
      },
    };
    const conversionType = 'call';
    const result = getConsentsDataFromIntegrationObj(message, conversionType);
    expect(result).toEqual({
      adPersonalization: 'DENIED',
      adUserData: 'GRANTED',
    });
  });
});

describe('getCallConversionPayload', () => {
  it('should call conversion payload with consent object and set default consent for adUserData', () => {
    const message = {
      properties: {
        callerId: '1234',
        callStartDateTime: '2022-01-01 12:32:45-08:00',
        conversionDateTime: '2022-01-01 12:32:45-08:00',
      },
    };
    const result = getCallConversionPayload(message, '9625812972', {
      adPersonalization: 'GRANTED',
    });
    expect(result).toEqual({
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadCallConversions`,
        path: CALL_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            callStartDateTime: '2022-01-01 12:32:45-08:00',
            callerId: '1234',
            consent: {
              adPersonalization: 'GRANTED',
              adUserData: 'UNSPECIFIED',
            },
            conversionDateTime: '2022-01-01 12:32:45-08:00',
          },
        ],
      },
    });
  });
  it('should call conversion payload with consent object', () => {
    const message = {
      properties: {
        callerId: '1234',
        callStartDateTime: '2022-01-01 12:32:45-08:00',
        conversionDateTime: '2022-01-01 12:32:45-08:00',
      },
    };
    const result = getCallConversionPayload(message, '9625812972', {
      adUserData: 'GRANTED',
      adPersonalization: 'DENIED',
    });
    expect(result).toEqual({
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadCallConversions`,
        path: CALL_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            callStartDateTime: '2022-01-01 12:32:45-08:00',
            callerId: '1234',
            consent: {
              adPersonalization: 'DENIED',
              adUserData: 'GRANTED',
            },
            conversionDateTime: '2022-01-01 12:32:45-08:00',
          },
        ],
      },
    });
  });
  it('should call conversion payload with consent object even if no consent input from UI as well as event level', () => {
    const message = {
      properties: {
        callerId: '1234',
        callStartDateTime: '2022-01-01 12:32:45-08:00',
        conversionDateTime: '2022-01-01 12:32:45-08:00',
      },
    };
    const result = getCallConversionPayload(message, '9625812972', {});
    expect(result).toEqual({
      endpointDetails: {
        endpoint: `https://googleads.googleapis.com/${API_VERSION}/customers/9625812972:uploadCallConversions`,
        path: CALL_CONVERSION_ENDPOINT_PATH,
      },
      payload: {
        conversions: [
          {
            callStartDateTime: '2022-01-01 12:32:45-08:00',
            callerId: '1234',
            consent: {
              adPersonalization: 'UNSPECIFIED',
              adUserData: 'UNSPECIFIED',
            },
            conversionDateTime: '2022-01-01 12:32:45-08:00',
          },
        ],
      },
    });
  });
});

describe('getAddConversionPayload', () => {
  const workspaceId = 'workspace-enabled';
  const createValidMessage = (overrides = {}) => ({
    event: 'testEvent',
    timestamp: '2022-01-01T12:32:45Z',
    properties: {
      revenue: 100,
      currency: 'USD',
      ...(overrides.properties || {}),
    },
    traits: {
      email: 'test@example.com',
      phone: '+1234567890',
      ...(overrides.traits || {}),
    },
  });
  const itemProperties = {
    item_id: 'item-1',
    merchantId: '123456789',
    feedCountryCode: 'US',
    feedLanguageCode: 'en',
    quantity: '2',
  };
  const defaultConfig = {
    validateOnly: false,
    hashUserIdentifier: true,
    defaultUserIdentifier: 'email',
  };
  const buildPayload = (properties = {}, currentWorkspaceId = workspaceId) =>
    getAddConversionPayload(
      createValidMessage({ properties }),
      defaultConfig,
      {},
      'customers/123/conversionActions/456',
      currentWorkspaceId,
    );
  const originalStoreSalesItemAttributionFlag = process.env[STORE_SALES_ITEM_ATTRIBUTION_FLAG];
  const setStoreSalesItemAttributionFlag = (value) => {
    if (value === undefined) {
      delete process.env[STORE_SALES_ITEM_ATTRIBUTION_FLAG];
    } else {
      process.env[STORE_SALES_ITEM_ATTRIBUTION_FLAG] = value;
    }
  };

  afterEach(() => {
    setStoreSalesItemAttributionFlag(originalStoreSalesItemAttributionFlag);
  });

  it('should create add conversion payload with default config', () => {
    const message = createValidMessage();

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email',
    };

    const result = getAddConversionPayload(message, config, {});

    expect(result.enable_partial_failure).toBe(false);
    expect(result.enable_warnings).toBe(false);
    expect(result.validate_only).toBe(false);
    expect(result.operations.create.transaction_attribute.transaction_date_time).toBeDefined();
    expect(result.operations.create.userIdentifiers[0].hashedEmail).toBeDefined();
    expect(result.operations.create.consent).toBeDefined();
  });

  it('should hash email when hashUserIdentifier is true and email is a string', () => {
    const message = createValidMessage();

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email',
    };

    const result = getAddConversionPayload(message, config, {});

    // Email should be hashed
    expect(result.operations.create.userIdentifiers[0].hashedEmail).not.toBe('test@example.com');
    expect(result.operations.create.userIdentifiers[0].hashedEmail).toBe(
      sha256('test@example.com').toString(),
    );
  });

  it('should not hash email when hashUserIdentifier is false', () => {
    const message = createValidMessage();

    const config = {
      validateOnly: false,
      hashUserIdentifier: false,
      defaultUserIdentifier: 'email',
    };

    const result = getAddConversionPayload(message, config, {});

    // Email should not be hashed
    expect(result.operations.create.userIdentifiers[0].hashedEmail).toBe('test@example.com');
  });

  it('should hash phone when hashUserIdentifier is true and phone is a string', () => {
    const message = createValidMessage({
      traits: { email: undefined, phone: '+1234567890' },
    });

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'phone',
    };

    const result = getAddConversionPayload(message, config, {});

    // Phone should be hashed
    expect(result.operations.create.userIdentifiers[0].hashedPhoneNumber).not.toBe('+1234567890');
    expect(result.operations.create.userIdentifiers[0].hashedPhoneNumber).toBe(
      sha256('+1234567890').toString(),
    );
  });

  it('should use alternative identifier when default identifier is not available', () => {
    const message = createValidMessage({
      traits: { email: undefined, phone: '+1234567890' },
    });

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email', // Email is not available in the message
    };

    const result = getAddConversionPayload(message, config, {});

    // Should use phone as alternative
    expect(result.operations.create.userIdentifiers[0].hashedEmail).toBeUndefined();
    expect(result.operations.create.userIdentifiers[0].hashedPhoneNumber).toBeDefined();
  });

  it('should handle empty userIdentifiers when no identifiers are available', () => {
    const message = createValidMessage({
      traits: { email: {}, phone: {} },
    });

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email',
    };

    const result = getAddConversionPayload(message, config, {});

    // Should have empty userIdentifiers
    expect(result.operations.create.userIdentifiers[0]).toEqual({
      hashedEmail: {},
    });
  });

  it('should convert transaction amount to micros', () => {
    const message = createValidMessage({
      properties: { revenue: 100 },
    });

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email',
    };

    const result = getAddConversionPayload(message, config, {});

    // Should convert to micros (100 * 1000000)
    expect(result.operations.create.transaction_attribute.transaction_amount_micros).toBe(
      '100000000',
    );
  });

  it('should set consent object from eventLevelConsentsData', () => {
    const message = createValidMessage();

    const config = {
      validateOnly: false,
      hashUserIdentifier: true,
      defaultUserIdentifier: 'email',
    };

    const eventLevelConsentsData = {
      adUserData: 'GRANTED',
      adPersonalization: 'DENIED',
    };

    const result = getAddConversionPayload(message, config, eventLevelConsentsData);

    // Should set consent from eventLevelConsentsData
    expect(result.operations.create.consent).toEqual({
      adUserData: 'GRANTED',
      adPersonalization: 'DENIED',
    });
  });

  it.each([
    ['unset', undefined, workspaceId],
    ['nonmatching workspace', 'another-workspace', workspaceId],
    ['missing workspace metadata', workspaceId, null],
  ])(
    'keeps the aggregate payload byte-identical when the flag is %s',
    (_description, flagValue, currentWorkspaceId) => {
      setStoreSalesItemAttributionFlag(flagValue);
      const aggregatePayload = buildPayload({}, currentWorkspaceId);
      const itemPayload = buildPayload(itemProperties, currentWorkspaceId);

      expect(JSON.stringify(itemPayload)).toBe(JSON.stringify(aggregatePayload));
    },
  );

  it.each([
    ['matching workspace', workspaceId],
    ['trimmed workspace list', `another-workspace, ${workspaceId} `],
    ['all workspaces', 'ALL'],
  ])('adds item attribution for %s', (_description, flagValue) => {
    setStoreSalesItemAttributionFlag(flagValue);

    const payload = buildPayload(itemProperties);

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: 'item-1',
      merchant_id: 123456789,
      country_code: 'US',
      language_code: 'en',
      quantity: 2,
    });
  });

  it.each([
    ['item properties are absent', {}],
    ['item ID is missing', { merchantId: '123456' }],
    ['merchant ID is missing', { item_id: 'item-1' }],
    [
      'a single product has no item ID',
      { item_id: 'flat-item', merchantId: '123456', products: [{ quantity: 2 }] },
    ],
    ['a basket has no merchant ID', { products: [{ product_id: 'p1' }, { product_id: 'p2' }] }],
    ['no basket product has an item ID', { merchantId: '123456', products: [{}, { quantity: 1 }] }],
    ...[
      ['zero string', '0'],
      ['zero number', 0],
      ['decimal string', '1.5'],
      ['decimal number', 1.5],
      ['non-decimal string', 'merchant-1'],
      ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
      ['unsafe digit string', '12345678901234567890'],
      ['boolean', false],
      ['object', { value: 123 }],
    ].map(([description, merchantId]) => [
      `merchant ID is a ${description}`,
      { item_id: 'item-1', merchantId },
    ]),
  ])('keeps the payload aggregate-only when %s', (_description, properties) => {
    const aggregatePayload = buildPayload();
    setStoreSalesItemAttributionFlag(workspaceId);

    expect(JSON.stringify(buildPayload(properties))).toBe(JSON.stringify(aggregatePayload));
  });

  it.each([
    ['item_id', { item_id: 101, product_id: 202, sku: 303 }, '101'],
    ['product_id', { product_id: 202, sku: 303 }, '202'],
    ['sku', { sku: 303 }, '303'],
  ])('uses the first available flat %s source', (_description, properties, expectedItemId) => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({ merchant_id: '123456', ...properties });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: expectedItemId,
      merchant_id: 123456,
    });
  });

  it('uses the item ID and quantity of a single product over flat values', () => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({
      item_id: 'flat-item',
      quantity: 9,
      merchantId: '123456',
      products: [{ product_id: 'nested-item', sku: 'nested-sku', quantity: '4' }],
    });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: 'nested-item',
      merchant_id: 123456,
      quantity: 4,
    });
  });

  it.each([
    ['item_id', { item_id: 101, product_id: 202, sku: 303 }, '101'],
    ['product_id', { product_id: 202, sku: 303 }, '202'],
    ['sku', { sku: 303 }, '303'],
  ])('uses the first available product %s source', (_description, product, expectedItemId) => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({ merchantId: '123456', products: [product] });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: expectedItemId,
      merchant_id: 123456,
    });
  });

  it.each([
    ['digit string', '1234567890', 1234567890],
    ['safe integer', 1234567890, 1234567890],
  ])('normalizes valid %s merchant IDs', (_description, merchantId, expectedMerchantId) => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({ item_id: 'item-1', merchantId });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: 'item-1',
      merchant_id: expectedMerchantId,
    });
  });

  it.each([
    ['missing', undefined],
    ['decimal number', 1.5],
    ['decimal string', '1.5'],
    ['zero', 0],
    ['negative number', -1],
    ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
    ['boolean', true],
    ['object', { value: 2 }],
  ])('omits %s quantity', (_description, quantity) => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({ item_id: 'item-1', merchantId: '123456', quantity });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: 'item-1',
      merchant_id: 123456,
    });
  });

  it('fans a multi-item basket out into one operation per product carrying the full order value', () => {
    const aggregatePayload = buildPayload();
    setStoreSalesItemAttributionFlag(workspaceId);
    const withItemAttribute = (itemAttribute) => ({
      create: {
        ...aggregatePayload.operations.create,
        transaction_attribute: {
          ...aggregatePayload.operations.create.transaction_attribute,
          item_attribute: itemAttribute,
        },
      },
    });

    const payload = buildPayload({
      ...itemProperties,
      products: [{ product_id: 'product-1', quantity: 3 }, { sku: 'sku-2' }],
    });

    expect(payload).toEqual({
      ...aggregatePayload,
      operations: [
        withItemAttribute({
          item_id: 'product-1',
          merchant_id: 123456789,
          country_code: 'US',
          language_code: 'en',
          quantity: 3,
        }),
        withItemAttribute({
          item_id: 'sku-2',
          merchant_id: 123456789,
          country_code: 'US',
          language_code: 'en',
        }),
      ],
    });
  });

  it('keeps a single operation when only one product in a basket is attributable', () => {
    setStoreSalesItemAttributionFlag(workspaceId);

    const payload = buildPayload({
      merchantId: '123456',
      products: [{ product_id: 'product-1' }, { quantity: 2 }],
    });

    expect(payload.operations.create.transaction_attribute.item_attribute).toEqual({
      item_id: 'product-1',
      merchant_id: 123456,
    });
  });
});

describe('getConversionActionIds', () => {
  const MCC = '9998887777';
  const metadata = { secret: { access_token: 'test-token' } };
  const Config = { subAccount: true, loginCustomerId: MCC };

  // Use unique customerIds per test to avoid cache interference across tests
  let testCounter = 0;
  const getUniqueCustomerId = () => `${Date.now()}${++testCounter}`;

  beforeEach(() => {
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN = 'test-dev-token';
    jest.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
  });

  const testCases = [
    {
      name: 'should prefer conversion action owned by customerId when MCC action comes first',
      conversionNames: ['Purchase'],
      buildApiResults: (cid) => [
        { name: 'Purchase', owner: MCC, actionId: '50001' },
        { name: 'Purchase', owner: cid, actionId: '70002' },
      ],
      buildExpected: (cid) => ({
        Purchase: `customers/${cid}/conversionActions/70002`,
      }),
    },
    {
      name: 'should prefer customerId action even if it appears before MCC action',
      conversionNames: ['Purchase'],
      buildApiResults: (cid) => [
        { name: 'Purchase', owner: cid, actionId: '70002' },
        { name: 'Purchase', owner: MCC, actionId: '50001' },
      ],
      buildExpected: (cid) => ({
        Purchase: `customers/${cid}/conversionActions/70002`,
      }),
    },
    {
      name: 'should fall back to MCC action when no customerId-owned action exists',
      conversionNames: ['Purchase'],
      buildApiResults: () => [{ name: 'Purchase', owner: MCC, actionId: '50001' }],
      buildExpected: (cid) => ({
        Purchase: `customers/${cid}/conversionActions/50001`,
      }),
    },
  ];

  it.each(testCases)('$name', async ({ conversionNames, buildApiResults, buildExpected }) => {
    const customerId = getUniqueCustomerId();

    const results = buildApiResults(customerId).map(({ name, owner, actionId }) => ({
      conversionAction: {
        name,
        resourceName: `customers/${customerId}/conversionActions/${actionId}`,
        ownerCustomer: `customers/${owner}`,
      },
    }));

    httpPOST.mockResolvedValue({
      success: true,
      response: { data: [{ results }], status: 200 },
    });

    const result = await getConversionActionIds({
      Config,
      customerId,
      conversionNames,
      metadata,
    });

    expect(result).toEqual(buildExpected(customerId));
  });
});
