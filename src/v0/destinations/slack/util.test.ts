import { process as processSlack } from './transform';
import { process as processDiscord } from '../discord/transform';
import { stringifyJSON } from './util';

describe('stringifyJSON', () => {
  const nullPrototypeValue = Object.assign(Object.create(null), { x: 1 });
  const values = {
    nullPrototypeValue,
    overridden: { toString: 'x' },
    nested: { detail: { count: 2 } },
    list: ['a', 1],
    count: 5,
    active: false,
    empty: null,
    missing: undefined,
  };

  it.each([
    {
      name: 'all keys without an allowlist',
      allowlist: undefined,
      expected:
        'nullPrototypeValue: {"x":1} overridden: {"toString":"x"} nested: [object Object] list: a,1 count: 5 active: false empty: null missing: undefined ',
    },
    {
      name: 'only allowlisted keys',
      allowlist: ['overridden', 'count', 'empty'],
      expected: 'overridden: {"toString":"x"} count: 5 empty: null ',
    },
  ])('formats $name', ({ allowlist, expected }) => {
    expect(stringifyJSON(values, allowlist)).toBe(expected);
  });
});

describe('default Identify template', () => {
  const objectTrait = Object.assign(Object.create(null), { tier: 'gold' });
  const message = {
    type: 'identify',
    userId: '123',
    context: { traits: { name: 'Test User', tier: objectTrait } },
  };
  const config = {
    webhookUrl: 'https://example.com/webhook',
    whitelistedTraitsSettings: [{ trait: 'tier' }],
  };

  it.each([
    {
      name: 'Slack',
      process: processSlack,
      extractText: (result) => JSON.parse(result[0].body.FORM.payload).text,
    },
    { name: 'Discord', process: processDiscord, extractText: (result) => result.body.JSON.content },
  ])('formats null-prototype trait in $name', ({ process, extractText }) => {
    const result = process({ message, destination: { Config: config } });
    expect(extractText(result)).toContain('Identified Test User');
    expect(extractText(result)).toContain('tier: {&quot;tier&quot;:&quot;gold&quot;}');
  });
});
