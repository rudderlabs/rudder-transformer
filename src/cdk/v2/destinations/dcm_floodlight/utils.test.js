const { encodeParamValue } = require('./utils');

describe('encodeParamValue', () => {
  it.each([
    ['reserved characters', 'A;B/C?D#E=F&G 100%', 'A%3BB%2FC%3FD%23E%3DF%26G%20100%25'],
    ['a number', 12.5, '12.5'],
    ['a valid surrogate pair', '😀', '%F0%9F%98%80'],
    ['an unpaired high surrogate', 'a\uD800b', 'a%EF%BF%BDb'],
    ['an unpaired low surrogate', '\uDC00', '%EF%BF%BD'],
  ])('should encode %s', (_, value, expected) => {
    expect(encodeParamValue(value)).toBe(expected);
  });
});
