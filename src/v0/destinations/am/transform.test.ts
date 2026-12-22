import { InstrumentationError } from '@rudderstack/integrations-lib';

const { process } = require('./transform');

const destination = {
  ID: '2HMA5LQopuVYs8sCJEvXYYim38M',
  Name: 'Amplitude',
  DestinationDefinition: { Name: 'AM' },
  Config: {
    apiKey: 'test-api-key',
    residencyServer: 'standard',
  },
  Enabled: true,
};

const buildIdentify = (traits) => ({
  message: {
    type: 'identify',
    userId: 'user-1',
    anonymousId: 'anon-1',
    context: { traits },
    timestamp: '2026-09-02T17:51:13.000Z',
  },
  destination,
});

describe('AM userPropertiesHandler - trait keys that set-value refuses to write', () => {
  // Reproduces the production crash reported by Bugsnag: a trait literally named
  // `constructor` was passed straight into `set-value`, which threw
  // `Cannot set unsafe key: "constructor"`. That plain Error was classified as a
  // retryable 500, so the job was retried until its TTL even though the payload could
  // never succeed. It is now an InstrumentationError, which aborts as a 4xx.
  it.each(['constructor', '__proto__', 'prototype'])(
    'raises an InstrumentationError for a trait named "%s"',
    (reservedKey) => {
      const input = buildIdentify({ email: 'a@b.com', [reservedKey]: 'boom' });

      expect(() => process(input)).toThrow(InstrumentationError);
    },
  );

  it('reports the offending key path in the error message', () => {
    const input = buildIdentify({ email: 'a@b.com', constructor: 'boom' });

    expect(() => process(input)).toThrow(/user_properties\.constructor/);
    expect(() => process(input)).toThrow(/Cannot set unsafe key: "constructor"/);
  });

  it('raises an InstrumentationError for a nested reserved key such as "address.constructor"', () => {
    const input = buildIdentify({ email: 'a@b.com', 'address.constructor': 'boom' });

    expect(() => process(input)).toThrow(InstrumentationError);
  });

  it('raises an InstrumentationError for a group call with a reserved group_type', () => {
    const input = {
      message: {
        type: 'group',
        userId: 'user-1',
        groupId: 'group-1',
        integrations: {
          Amplitude: { groups: { group_type: 'constructor', group_value: 'acme' } },
        },
        timestamp: '2026-09-02T17:51:13.000Z',
      },
      destination,
    };

    expect(() => process(input)).toThrow(InstrumentationError);
  });

  it('leaves ordinary traits alone', () => {
    const input = buildIdentify({ email: 'a@b.com', plan: 'pro', tier: 'gold' });

    const [{ body }] = process(input);
    const [event] = body.JSON.events;

    expect(event.user_properties).toMatchObject({
      email: 'a@b.com',
      plan: 'pro',
      tier: 'gold',
    });
  });

  it('does not pollute Object.prototype via a __proto__ trait', () => {
    // JSON.parse creates `__proto__` as a real own property rather than invoking the
    // setter, which is exactly how such a trait reaches us off the wire.
    const traits = JSON.parse('{"email":"a@b.com","__proto__":{"polluted":"yes"}}');

    expect(() => process(buildIdentify(traits))).toThrow(InstrumentationError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('AM malformed traits', () => {
  const configWithTraitOperations = {
    ...destination.Config,
    enableEnhancedUserOperations: true,
    traitsToIncrement: [{ traits: 'visits' }],
    traitsToSetOnce: [{ traits: 'first_name' }],
    traitsToAppend: [{ traits: 'tags' }],
    traitsToPrepend: [{ traits: 'recent' }],
  };
  const configs = [
    { configName: 'no trait operations', Config: destination.Config, emptyUserProperties: {} },
    // the dashboard saves an empty row by default, which was enough to trigger the crash
    {
      configName: 'an empty trait operation row',
      Config: { ...destination.Config, traitsToIncrement: [{ traits: '' }] },
      emptyUserProperties: {},
    },
    {
      configName: 'all trait operations',
      Config: configWithTraitOperations,
      emptyUserProperties: { $set: {} },
    },
  ];
  const malformedTraits = [
    { traitsName: 'string', traits: 'not-an-object' },
    { traitsName: 'array', traits: ['a', 'b'] },
  ];
  const locations = [
    { location: 'traits', place: (traits) => ({ traits }) },
    { location: 'context.traits', place: (traits) => ({ context: { traits } }) },
  ];
  const cases = configs.flatMap((config) =>
    malformedTraits.flatMap((malformed) =>
      locations.map((location) => ({ ...config, ...malformed, ...location })),
    ),
  );

  const buildEvent = (type, traitsFields, Config) => ({
    message: {
      type,
      userId: 'user-1',
      anonymousId: 'anon-1',
      timestamp: '2026-09-02T17:51:13.000Z',
      ...(type === 'track' && { event: 'Clicked', properties: { button: 'buy' } }),
      ...traitsFields,
    },
    destination: { ...destination, Config },
  });

  it.each(cases)(
    'drops $traitsName $location on identify with $configName',
    ({ traits, place, Config, emptyUserProperties }) => {
      const [{ body }] = process(buildEvent('identify', place(traits), Config));
      const [event] = body.JSON.events;

      // the whole event is compared: string traits used to leak into device_id, country, etc.
      expect(JSON.parse(JSON.stringify(event))).toEqual({
        event_type: '$identify',
        user_id: 'user-1',
        device_id: 'anon-1',
        time: 1788371473000,
        session_id: -1,
        library: 'rudderstack',
        user_properties: emptyUserProperties,
      });
    },
  );

  it.each(cases)(
    'drops $traitsName $location on track with $configName and keeps the event',
    ({ traits, place, Config, emptyUserProperties }) => {
      const [{ body }] = process(buildEvent('track', place(traits), Config));
      const [event] = body.JSON.events;

      expect(JSON.parse(JSON.stringify(event))).toEqual({
        event_type: 'Clicked',
        user_id: 'user-1',
        device_id: 'anon-1',
        time: 1788371473000,
        session_id: -1,
        library: 'rudderstack',
        event_properties: { button: 'buy' },
        user_properties: emptyUserProperties,
      });
    },
  );

  it.each(malformedTraits)(
    'rejects a group call that reads its group from $traitsName traits',
    ({ traits }) => {
      const Config = { ...destination.Config, groupTypeTrait: 'type', groupValueTrait: 'name' };

      expect(() => process(buildEvent('group', { traits }, Config))).toThrow(
        'Group call parameters are not valid',
      );
    },
  );

  it.each(
    malformedTraits.flatMap((malformed) => [
      { ...malformed, type: 'identify' },
      { ...malformed, type: 'track' },
    ]),
  )('uses context.traits on $type when top-level traits is a $traitsName', ({ traits, type }) => {
    const fields = { traits, context: { traits: { plan: 'pro' } } };
    const [{ body }] = process(buildEvent(type, fields, destination.Config));

    expect(body.JSON.events[0].user_properties).toEqual({ plan: 'pro' });
  });

  it('still applies trait operations to object traits', () => {
    const traits = { visits: 1, first_name: 'Ada', tags: 'x', recent: 'y', plan: 'pro' };
    const [{ body }] = process(buildEvent('identify', { traits }, configWithTraitOperations));

    expect(body.JSON.events[0].user_properties).toEqual({
      $add: { visits: 1 },
      $setOnce: { first_name: 'Ada' },
      $append: { tags: 'x' },
      $prepend: { recent: 'y' },
      $set: { plan: 'pro' },
    });
  });
});
