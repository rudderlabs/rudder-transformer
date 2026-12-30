import { httpPOST } from '../../../adapters/network';
import { processDeleteUsers } from './deleteUsers';

jest.mock('../../../adapters/network', () => ({
  ...jest.requireActual('../../../adapters/network'),
  httpPOST: jest.fn(),
}));

const mockedHttpPOST = jest.mocked(httpPOST);

const deletionRequest = (dataCenter: string) => ({
  config: { dataCenter, restApiKey: 'test-rest-api-key' },
  userAttributes: [{ userId: 'user-1' }],
});

describe('Braze user deletion endpoint', () => {
  const endpoints = [
    { dataCenter: 'AU-01', url: 'https://rest.au-01.braze.com/users/delete' },
    { dataCenter: 'EU-01', url: 'https://rest.fra-01.braze.eu/users/delete' },
    { dataCenter: 'US-01', url: 'https://rest.iad-01.braze.com/users/delete' },
    { dataCenter: 'US-03', url: 'https://rest.iad-03.braze.com/users/delete' },
  ];

  beforeEach(() => {
    mockedHttpPOST.mockReset();
  });

  it.each(endpoints)('posts $dataCenter deletions to $url', async ({ dataCenter, url }) => {
    mockedHttpPOST.mockResolvedValue({
      success: true,
      response: { status: 201, data: { deleted: 1, message: 'success' }, headers: {} },
    });

    const result = await processDeleteUsers(deletionRequest(dataCenter));

    expect(result).toEqual({ statusCode: 200, status: 'successful' });
    expect(mockedHttpPOST).toHaveBeenCalledTimes(1);
    expect(mockedHttpPOST.mock.calls[0][0]).toBe(url);
  });

  it('rejects an unsupported region before posting', async () => {
    await expect(processDeleteUsers(deletionRequest('INVALID-01'))).rejects.toThrow(
      'Invalid Data Center: INVALID-01, valid values are EU, US, AU',
    );
    expect(mockedHttpPOST).not.toHaveBeenCalled();
  });
});
