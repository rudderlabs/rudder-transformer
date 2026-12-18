import {
  destination as destinationFixture,
  generateMetadata,
} from '../../../../test/integrations/destinations/x_audience/common';
import { batchEvents } from './utils';

jest.mock('./config', () => ({
  ...jest.requireActual('./config'),
  MAX_PAYLOAD_SIZE_IN_BYTES: 400,
}));

const destination = destinationFixture as any;

const buildEvent = (jobId: number) =>
  ({
    message: {
      operation_type: 'Update',
      params: { users: [{ email: [`${jobId}`.repeat(150)] }] },
    },
    metadata: generateMetadata(jobId),
    destination,
  }) as any;

describe('batchEvents', () => {
  it('keeps every job when a group is split by payload size', () => {
    const responses = batchEvents([1, 2, 3, 4, 5].map(buildEvent), destination);
    const delivered = responses.map(({ batchedRequest, metadata }: any) => ({
      users: JSON.parse(batchedRequest.body.JSON_ARRAY.batch).flatMap(
        (operation: any) => operation.params.users,
      ).length,
      jobIds: metadata.map(({ jobId }: any) => jobId),
    }));

    expect(delivered).toEqual([
      { users: 2, jobIds: [1, 2] },
      { users: 2, jobIds: [3, 4] },
      { users: 1, jobIds: [5] },
    ]);
  });
});
