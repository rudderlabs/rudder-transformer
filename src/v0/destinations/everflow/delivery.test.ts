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

  it.each([
    {
      name: 'no attribution',
      params: {
        nid: 'secret-network',
        verification_token: 'secret-token',
        unexpected: 'secret-key',
      },
      sent: 'none',
    },
    {
      name: 'partial attribution',
      params: {
        nid: 'secret-network',
        verification_token: 'secret-token',
        transaction_id: 'secret-click',
        oid: 'secret-offer',
        aid: 314,
        email: 'secret@example.com',
        adv_event_id: 'secret-event',
        unexpected: 'secret-key',
      },
      sent: 'transaction_id, oid, aid, email, adv_event_id',
    },
  ])('aborts HTTP 204 with names only for $name', ({ params, sent }) => {
    const reason = `Everflow rejected the conversion (status 204); attribution parameters sent: ${sent}. Check that nid, oid and event IDs are valid and belong together. See Everflow Conversion Report → Show Rejected for the rejection reason.`;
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
