import {
  resolveDeliverySpec,
  retry,
} from '../../../services/destination/destinationIntegration/destinationIntegration';
import { Integration } from './routerTransform';

const spec = resolveDeliverySpec(Integration);
const context = (destinationVersion: number, response: unknown) =>
  ({
    request: { destinationVersion },
    status: 401,
    response,
  }) as Parameters<NonNullable<(typeof spec.statusOverrides)[401]>>[0];

describe('Zendesk delivery authentication', () => {
  it.each([
    {
      name: 'v2 invalid_token',
      version: 2,
      response: { error: 'invalid_token' },
      refresh: true,
    },
    {
      name: 'v2 other error',
      version: 2,
      response: { error: 'unauthorized', error_description: 'invalid_token' },
      refresh: false,
    },
    { name: 'v2 empty body', version: 2, response: {}, refresh: false },
    { name: 'v2 null body', version: 2, response: null, refresh: false },
    {
      name: 'v2 non-JSON body',
      version: 2,
      response: '{"error":"invalid_token"}',
      refresh: false,
    },
    { name: 'v1 invalid_token', version: 1, response: { error: 'invalid_token' }, refresh: false },
  ])('$name returns the expected verdict', ({ version, response, refresh }) => {
    const fallback = jest.fn(() => retry('default 401'));
    const result = spec.statusOverrides[401]?.(context(version, response), fallback);
    if (refresh) {
      expect(result).toEqual({
        kind: 'retry',
        reason: 'Zendesk OAuth access token expired',
        as: 'authExpired',
      });
      expect(fallback).not.toHaveBeenCalled();
    } else {
      expect(result).toEqual(retry('default 401'));
      expect(fallback).toHaveBeenCalledTimes(1);
    }
  });
});
