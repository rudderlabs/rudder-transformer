import { maskApiKey } from './maskApiKey';

describe('maskApiKey', () => {
  it.each([
    ['Invalid API key: fake-key-123', 'Invalid API key: ******'],
    ['Invalid API Key: fake key 123', 'Invalid API Key: ******'],
  ])('masks the key in %j and keeps the rest of the response', (message, expected) => {
    const brazeResponse = { status: 401, response: { message, errors: [] } };

    expect(maskApiKey(brazeResponse)).toEqual({
      status: 401,
      response: { message: expected, errors: [] },
    });
    expect(brazeResponse.response.message).toBe(message);
  });

  it.each([
    { status: 401, response: { message: 'Invalid API Key' } },
    { status: 201, response: { message: 'success' } },
    { status: 500, response: '' },
    { status: 500, response: undefined },
  ])('returns %j as it is', (brazeResponse) => {
    expect(maskApiKey(brazeResponse)).toBe(brazeResponse);
  });
});
