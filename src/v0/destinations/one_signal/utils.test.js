const {
  getOneSignalAliases,
  getProductPurchasesDetails,
  getSubscriptions,
  removeInvalidProperties,
} = require('./util');

describe('getOneSignalAliases', () => {
  // returns aliases when integrationsObj contains aliases
  it('should return aliases when integrationsObj contains aliases', () => {
    const message = {
      someKey: 'someValue',
      integrations: { one_signal: { aliases: { alias1: 'value1' } } },
    };
    const result = getOneSignalAliases(message);
    expect(result).toEqual({ alias1: 'value1' });
  });

  // handles null or undefined message parameter gracefully
  it('should handle null or undefined message parameter gracefully', () => {
    let result = getOneSignalAliases(null);
    expect(result).toEqual({});
    result = getOneSignalAliases(undefined);
    expect(result).toEqual({});
  });

  // returns an empty object when integrationsObj does not contain aliases
  it('should return an empty object when integrationsObj does not contain aliases', () => {
    const message = { someKey: 'someValue', integrations: { one_signal: {} } };
    const result = getOneSignalAliases(message);
    expect(result).toEqual({});
  });

  // handles message parameter with unexpected structure
  it('should handle message parameter with unexpected structure', () => {
    const message = null;
    const result = getOneSignalAliases(message);
    expect(result).toEqual({});
  });
});

describe('getSubscriptions', () => {
  const iosToken = 'a1'.repeat(32);
  const mobile = (device) => ({ channel: 'mobile', context: { device } });
  const override = (deviceType, identifier) => ({
    integrations: { one_signal: { deviceType, identifier } },
  });
  const user = (traits) => ({ context: { traits } });
  const cases = [
    ['SDK iOS', mobile({ type: 'iOS', token: iosToken }), [['iOSPush', iosToken]]],
    ['SDK Android', mobile({ type: 'Android', token: 'fcm' }), [['AndroidPush', 'fcm']]],
    ['a V2 type', mobile({ type: 'AndroidPush', token: 'fcm' }), [['AndroidPush', 'fcm']]],
    ['a device without a token', mobile({ type: 'Android', id: 'device-id' }), undefined],
    ['an iOS token that is not hex', mobile({ type: 'ios', token: 'fcm:token' }), undefined],
    ['an unknown type', mobile({ type: 'constructor', token: 'x' }), undefined],
    ['a V1 numeric type', override(1, 'fcm'), [['AndroidPush', 'fcm']]],
    ['a V1 numeric type 0', override(0, iosToken), [['iOSPush', iosToken]]],
    [
      'an empty type override',
      { ...override('', 'x'), ...mobile({ type: 'Android', token: 'fcm' }) },
      [['AndroidPush', 'fcm']],
    ],
    [
      'an override phone with separators',
      override(14, '+1 415-555-0100'),
      [['SMS', '+14155550100']],
    ],
    ['a phone with a trunk zero', user({ phone: '+44 (0)20 7946 0958' }), undefined],
    ['a V1 numeric string type', override('0', iosToken), [['iOSPush', iosToken]]],
    ['a lowercase email type', override('email', 'a@example.com'), [['Email', 'a@example.com']]],
    [
      'separators in the phone and spaces around the email',
      user({ email: ' a@example.com ', phone: '+1 (415) 555-0100' }),
      [
        ['Email', 'a@example.com'],
        ['SMS', '+14155550100'],
      ],
    ],
    [
      'an invalid phone next to a valid email',
      user({ email: 'a@example.com', phone: '(415) 555-0100' }),
      [['Email', 'a@example.com']],
    ],
    [
      'an invalid email next to a valid phone',
      user({ email: 'not-an-email', phone: '+14155550100' }),
      [['SMS', '+14155550100']],
    ],
  ];
  it.each(cases)('handles %s', (_, message, expected) => {
    const result = getSubscriptions(message, { emailDeviceType: true, smsDeviceType: true });
    expect(result?.map(({ type, token }) => [type, token])).toEqual(expected);
  });
});

describe('removeInvalidProperties', () => {
  const cases = [
    [
      { timezone_id: 'Europe/Paris', lat: 0, long: -180 },
      { timezone_id: 'Europe/Paris', lat: 0, long: -180 },
    ],
    [{ timezone_id: 'GMT+0100', country: 'US' }, { country: 'US' }],
    [{ timezone_id: 'europe/paris' }, {}],
    [{ timezone_id: 5 }, {}],
    [
      { lat: '48.8', long: '2.3' },
      { lat: 48.8, long: 2.3 },
    ],
    [{ lat: 48.8, long: 181 }, {}],
    [{ lat: '48,8', long: '2,3' }, {}],
    [{ lat: 'north', long: null }, {}],
  ];
  it.each(cases)('%j -> %j', (properties, expected) => {
    expect(removeInvalidProperties(properties)).toEqual(expected);
  });
});

describe('getProductPurchasesDetails', () => {
  const cases = [
    [
      { products: [{ sku: 3, iso: 'USD', quantity: '2', amount: 10.5 }, null] },
      [{ sku: '3', iso: 'USD', count: 2, amount: '10.5' }],
    ],
    [{ products: [{ sku: 'S', quantity: 1.5 }] }, [{ sku: 'S' }]],
    [{ products: [{ sku: 'S', quantity: '1,000' }] }, [{ sku: 'S' }]],
    [{ amount: 50 }, [{ amount: '50' }]],
    [{ plan: 'pro' }, []],
    [undefined, []],
  ];
  it.each(cases)('%j -> %j', (properties, expected) => {
    expect(getProductPurchasesDetails({ properties })).toEqual(expected);
  });
});
