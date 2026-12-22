import {
  firstJobIdentity,
  handleDeliveryResponse,
  toDeliveryV1Response,
  type DeliveryContext,
} from '../../../services/destination/destinationIntegration/delivery';
import type { ProxyMetdata, ProxyV1Request } from '../../../types';
import { Integration } from './routerTransform';

const metadata = {
  jobId: 1,
  attemptNum: 1,
  userId: 'user-1',
  sourceId: 'source-1',
  destinationId: 'everflow-dest-1',
  workspaceId: 'ws-1',
  secret: {},
  dontBatch: false,
} as ProxyMetdata;

const context = (
  status: number,
  response: unknown,
  params: Record<string, unknown> = {},
): DeliveryContext => ({
  status,
  response,
  jobs: [metadata],
  request: { body: { JSON: {} }, params } as unknown as ProxyV1Request,
  destinationConfig: {},
  ...firstJobIdentity([metadata]),
});

const deliver = (status: number, response: unknown, params?: Record<string, unknown>) => {
  const ctx = context(status, response, params);
  return toDeliveryV1Response(handleDeliveryResponse(Integration, ctx), ctx, 'EVERFLOW');
};

describe('Everflow delivery', () => {
  it('treats HTTP 200 as success', () => {
    expect(deliver(200, '')).toEqual({
      status: 200,
      message: '[EVERFLOW] Request processed successfully',
      response: [{ statusCode: 200, metadata, error: 'success' }],
    });
  });

  const NO_ROUTE =
    'No attribution sent: add transaction_id (click ID), or oid and affid, or coupon_code.';
  const NAMED = (name: string) => `${name} must be a numeric Everflow event ID.`;
  const CHECK_IDS = 'Check that nid, oid and event IDs are valid and belong together.';
  const base = {
    nid: 'secret-network',
    verification_token: 'secret-token',
    unexpected: 'secret-key',
  };

  it.each([
    { name: 'no attribution', params: base, hints: [NO_ROUTE] },
    {
      name: 'no attribution and an event name as adv_event_id',
      params: {
        ...base,
        adv_event_id: 'Purchase',
        event_name: 'Purchase',
        user_id: 'secret-user',
      },
      hints: [NO_ROUTE, NAMED('adv_event_id')],
    },
    {
      name: 'email without an offer',
      params: { ...base, email: 'secret@example.com' },
      hints: [NO_ROUTE],
    },
    {
      name: 'a click with a numeric adv_event_id',
      params: { ...base, transaction_id: 'secret-click', adv_event_id: '4242' },
      hints: ['Attribution sent: transaction_id.', CHECK_IDS],
    },
    {
      name: 'a click with an event name as event_id',
      params: { ...base, transaction_id: 'secret-click', event_id: 'Order Completed' },
      hints: ['Attribution sent: transaction_id.', CHECK_IDS, NAMED('event_id')],
    },
    {
      name: 'offer and partner with a numeric adv_event_id',
      params: { ...base, oid: 'secret-offer', affid: 'secret-partner', adv_event_id: 4242 },
      hints: ['Attribution sent: oid, affid.', CHECK_IDS],
    },
    {
      name: 'a coupon only',
      params: { ...base, coupon_code: 'SECRETCODE' },
      hints: ['Attribution sent: coupon_code.', CHECK_IDS],
    },
    {
      name: 'email with an offer',
      params: { ...base, email: 'secret@example.com', oid: 'secret-offer' },
      hints: ['Attribution sent: oid, email.', CHECK_IDS],
    },
  ])('aborts HTTP 204 with hints, never values, for $name', ({ params, hints }) => {
    const reason = [
      'Everflow rejected the conversion (status 204).',
      ...hints,
      'See Everflow Conversion Report → Show Rejected for the exact reason.',
    ].join(' ');
    const result = deliver(204, '', params);
    expect(result).toEqual({
      status: 204,
      message: `[EVERFLOW] ${reason}`,
      response: [{ statusCode: 400, metadata, error: reason }],
      statTags: { errorCategory: 'network', errorType: 'aborted' },
    });
    // No value, and no non-attribution key, may reach the stored error.
    const serialized = JSON.stringify(result);
    for (const value of Object.values(params)) {
      expect(serialized).not.toContain(String(value));
    }
    expect(serialized).not.toContain('verification_token');
    expect(serialized).not.toContain('unexpected');
  });

  it('treats a 204 request without params as unattributed', () => {
    const ctx = context(204, '');
    delete (ctx.request as { params?: unknown }).params;
    const reason = `Everflow rejected the conversion (status 204). ${NO_ROUTE} See Everflow Conversion Report → Show Rejected for the exact reason.`;
    expect(toDeliveryV1Response(handleDeliveryResponse(Integration, ctx), ctx, 'EVERFLOW')).toEqual(
      {
        status: 204,
        message: `[EVERFLOW] ${reason}`,
        response: [{ statusCode: 400, metadata, error: reason }],
        statTags: { errorCategory: 'network', errorType: 'aborted' },
      },
    );
  });

  it.each([
    {
      name: 'non-empty string',
      status: 400,
      response: '  rejected conversion  ',
      reason: 'rejected conversion',
      verdict: { kind: 'abort' },
    },
    {
      name: 'non-empty object',
      status: 400,
      response: { code: 12, error: 'invalid transaction' },
      reason: '{"code":12,"error":"invalid transaction"}',
      verdict: { kind: 'abort' },
    },
    {
      name: 'empty object',
      status: 400,
      response: {},
      reason:
        'Everflow rejected the conversion (status 400); no error detail returned. Check the Everflow conversion report.',
      verdict: { kind: 'abort' },
    },
    {
      name: 'empty string',
      status: 400,
      response: '   ',
      reason:
        'Everflow rejected the conversion (status 400); no error detail returned. Check the Everflow conversion report.',
      verdict: { kind: 'abort' },
    },
    {
      name: 'rate limit',
      status: 429,
      response: 'Rate limited',
      reason: 'Rate limited',
      verdict: { kind: 'retry', as: 'throttled' },
    },
    {
      name: 'server error',
      status: 500,
      response: '',
      reason:
        'Everflow rejected the conversion (status 500); no error detail returned. Check the Everflow conversion report.',
      verdict: { kind: 'retry' },
    },
  ])(
    'uses the complete $name response with the default status classification',
    ({ status, response, reason, verdict }) => {
      expect(handleDeliveryResponse(Integration, context(status, response))).toEqual({
        ...verdict,
        reason,
      });
    },
  );
});
