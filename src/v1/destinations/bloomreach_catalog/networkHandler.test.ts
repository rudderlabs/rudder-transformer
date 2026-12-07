import { TransformerProxyError } from '../../../v0/util/errorTypes';
import { DestinationPostTransformationService } from '../../../services/destination/postTransformation';
import type { MetaTransferObject, ProxyMetdata } from '../../../types';
import { networkHandler } from './networkHandler';

const jobs = [{ jobId: 1 }, { jobId: 2 }, { jobId: 3 }] as ProxyMetdata[];
const handler = new networkHandler();
const metaTo = {
  metadatas: jobs,
  errorDetails: { destType: 'BLOOMREACH_CATALOG', module: 'destination', feature: 'dataDelivery' },
} as MetaTransferObject;
const abortTags = {
  errorCategory: 'network',
  errorType: 'aborted',
  ...metaTo.errorDetails,
};

describe('Bloomreach Catalog v1 2xx delivery responses', () => {
  const shapeMessage = 'BLOOMREACH_CATALOG: Unexpected response shape';
  const lengthMessage = 'BLOOMREACH_CATALOG: Response length does not match request';
  const invalidBatches = [
    { name: 'empty body', body: '', message: shapeMessage },
    { name: 'string body', body: 'unexpected response text', message: shapeMessage },
    { name: 'empty object', body: {}, message: shapeMessage },
    { name: 'object without results', body: { success: true }, message: shapeMessage },
    { name: 'null body', body: null, message: shapeMessage },
    { name: 'fewer results', body: [{ success: true }], message: lengthMessage },
    {
      name: 'more results',
      body: [{ success: true }, { success: true }, { success: true }, { success: true }],
      message: lengthMessage,
    },
  ];

  it.each(invalidBatches)('aborts every job without echoing $name', ({ body, message }) => {
    const destinationResponse = { status: 200, response: body };
    let thrown: unknown;
    try {
      handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TransformerProxyError);
    expect(thrown).toMatchObject({ message });
    expect((thrown as TransformerProxyError).destinationResponse).toBe('');
    expect(
      DestinationPostTransformationService.handlevV1DeliveriesFailureEvents(thrown, metaTo),
    ).toEqual({
      status: 400,
      message,
      statTags: abortTags,
      response: jobs.map((metadata) => ({ statusCode: 400, metadata, error: message })),
    });
  });

  it.each([
    { name: 'an unstringifiable nested error', errors: { properties: [{ toString: null }] } },
    { name: 'non-string error entries', errors: { properties: ['Bad field', { detail: 'x' }] } },
  ])('aborts only the job with $name', ({ errors }) => {
    const destinationResponse = {
      status: 200,
      response: [{ success: true }, { success: false, errors }, { success: true }],
    };
    expect(handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs })).toEqual({
      status: 200,
      message: '[BLOOMREACH_CATALOG Response V1 Handler] - Request Processed Successfully',
      destinationResponse,
      response: [
        { statusCode: 200, metadata: jobs[0], error: 'success' },
        {
          statusCode: 400,
          metadata: jobs[1],
          error: 'BLOOMREACH_CATALOG: Command rejected by destination',
        },
        { statusCode: 200, metadata: jobs[2], error: 'success' },
      ],
    });
  });

  it.each([
    { name: 'null', entry: null },
    { name: 'string', entry: 'unexpected response text' },
    { name: 'number', entry: 42 },
  ])('aborts only the job with a $name result', ({ entry }) => {
    const destinationResponse = {
      status: 200,
      response: [{ success: true }, entry, { success: true }],
    };
    expect(handler.responseHandler({ destinationResponse, rudderJobMetadata: jobs })).toEqual({
      status: 200,
      message: '[BLOOMREACH_CATALOG Response V1 Handler] - Request Processed Successfully',
      destinationResponse,
      response: [
        { statusCode: 200, metadata: jobs[0], error: 'success' },
        { statusCode: 400, metadata: jobs[1], error: 'BLOOMREACH_CATALOG: Invalid result entry' },
        { statusCode: 200, metadata: jobs[2], error: 'success' },
      ],
    });
  });
});
