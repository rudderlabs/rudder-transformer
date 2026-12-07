import { TransformerProxyError } from '../../../v0/util/errorTypes';
import { DestinationPostTransformationService } from '../../../services/destination/postTransformation';
import type { MetaTransferObject, ProxyMetdata } from '../../../types';
import { networkHandler } from './networkHandler';

const jobs = [{ jobId: 1 }, { jobId: 2 }, { jobId: 3 }] as ProxyMetdata[];
const handler = new networkHandler();
const metaTo = {
  metadatas: jobs,
  errorDetails: { destType: 'BLOOMREACH', module: 'destination', feature: 'dataDelivery' },
} as MetaTransferObject;
const abortTags = {
  errorCategory: 'network',
  errorType: 'aborted',
  ...metaTo.errorDetails,
};

describe('Bloomreach v1 2xx delivery responses', () => {
  const malformedBodies = [
    { name: 'empty body', body: '' },
    { name: 'string body', body: 'unexpected response text' },
    { name: 'empty object', body: {} },
    { name: 'object without results', body: { success: true } },
    { name: 'null body', body: null },
    { name: 'non-array results', body: { results: 'unexpected response text' } },
  ];

  it.each(malformedBodies)('aborts every job without echoing $name', ({ body }) => {
    const destinationResponse = { status: 200, response: body };
    let thrown: unknown;
    try {
      handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TransformerProxyError);
    expect(thrown).toMatchObject({ message: 'BLOOMREACH: Unexpected response shape' });
    expect((thrown as TransformerProxyError).destinationResponse).toBe('');
    expect(
      DestinationPostTransformationService.handlevV1DeliveriesFailureEvents(thrown, metaTo),
    ).toEqual({
      status: 400,
      message: 'BLOOMREACH: Unexpected response shape',
      statTags: abortTags,
      response: jobs.map((metadata) => ({
        statusCode: 400,
        metadata,
        error: 'BLOOMREACH: Unexpected response shape',
      })),
    });
  });

  it.each([
    { name: 'null', entry: null },
    { name: 'string', entry: 'unexpected response text' },
    { name: 'number', entry: 42 },
  ])('aborts only the job with a $name result', ({ entry }) => {
    const destinationResponse = {
      status: 200,
      response: { results: [{ success: true }, entry, { success: true }] },
    };
    expect(handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs })).toEqual({
      status: 200,
      message: '[BLOOMREACH Response V1 Handler] - Request Processed Successfully',
      destinationResponse,
      response: [
        { statusCode: 200, metadata: jobs[0], error: 'success' },
        { statusCode: 400, metadata: jobs[1], error: 'BLOOMREACH: Invalid result entry' },
        { statusCode: 200, metadata: jobs[2], error: 'success' },
      ],
    });
  });

  it.each([
    {
      name: 'missing errors',
      entry: { success: false },
      error: 'BLOOMREACH: Command rejected by destination',
    },
    {
      name: 'string errors',
      entry: { success: false, errors: 'unexpected response text' },
      error: 'BLOOMREACH: Command rejected by destination',
    },
    {
      name: 'object errors',
      entry: { success: false, errors: { detail: 'unexpected response text' } },
      error: 'BLOOMREACH: Command rejected by destination',
    },
    {
      name: 'array errors',
      entry: { success: false, errors: ['First error', 'Second error'] },
      error: 'First error, Second error',
    },
    {
      name: 'non-string error entries',
      entry: { success: false, errors: ['First error', { detail: 'unexpected response text' }] },
      error: 'BLOOMREACH: Command rejected by destination',
    },
    {
      name: 'unstringifiable nested error',
      entry: { success: false, errors: [{ toString: null }] },
      error: 'BLOOMREACH: Command rejected by destination',
    },
  ])('handles rejected commands with $name', ({ entry, error }) => {
    const destinationResponse = {
      status: 200,
      response: { results: [{ success: true }, entry, { success: true }] },
    };
    expect(handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs })).toEqual({
      status: 200,
      message: '[BLOOMREACH Response V1 Handler] - Request Processed Successfully',
      destinationResponse,
      response: [
        { statusCode: 200, metadata: jobs[0], error: 'success' },
        { statusCode: 400, metadata: jobs[1], error },
        { statusCode: 200, metadata: jobs[2], error: 'success' },
      ],
    });
  });
});
