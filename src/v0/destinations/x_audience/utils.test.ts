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

const buildEmail = (jobId: number, length: number) => `${jobId}`.repeat(length);

const buildEvent = (jobId: number, emailLength: number) => {
  const metadata = generateMetadata(jobId);
  return {
    message: {
      operation_type: 'Update',
      params: { users: [{ email: [buildEmail(jobId, emailLength)] }] },
    },
    metadata: { ...metadata, secret: { ...metadata.secret, accessToken: `token${jobId}` } },
    destination,
  } as any;
};

const splitCases = [
  {
    name: 'a group exceeds the limit',
    emailLengths: [150, 150, 150, 150, 150],
    expectedJobIds: [[1, 2], [3, 4], [5]],
  },
  {
    name: 'the first event alone exceeds the limit',
    emailLengths: [500, 150],
    expectedJobIds: [[1], [2]],
  },
  {
    name: 'the first event exceeds the limit only once wrapped in an operation',
    emailLengths: [370],
    expectedJobIds: [[1]],
  },
];

describe('batchEvents', () => {
  it.each(splitCases)(
    'sends every user once, signed with its own secret, when $name',
    ({ emailLengths, expectedJobIds }) => {
      const events = emailLengths.map((length, index) => buildEvent(index + 1, length));

      const delivered = batchEvents(events, destination).map(
        ({ batchedRequest, metadata }: any) => ({
          emails: JSON.parse(batchedRequest.body.JSON_ARRAY.batch).flatMap((operation: any) =>
            operation.params.users.flatMap((user: any) => user.email),
          ),
          jobIds: metadata.map(({ jobId }: any) => jobId),
          token: batchedRequest.headers.Authorization.match(/oauth_token="([^"]*)"/)[1],
        }),
      );

      expect(delivered).toEqual(
        expectedJobIds.map((jobIds) => ({
          emails: jobIds.map((jobId) => buildEmail(jobId, emailLengths[jobId - 1])),
          jobIds,
          token: `token${jobIds[0]}`,
        })),
      );
    },
  );
});
