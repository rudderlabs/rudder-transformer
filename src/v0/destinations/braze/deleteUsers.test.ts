import { httpPOST } from '../../../adapters/network';
import { processDeleteUsers } from './deleteUsers';
import type { BrazeDeleteUserEvent } from './types';

jest.mock('../../../adapters/network');

describe('processDeleteUsers', () => {
  it('masks the API key that Braze repeats in its 401 message', async () => {
    jest.mocked(httpPOST).mockResolvedValue({
      success: false,
      response: { response: { status: 401, data: { message: 'Invalid API key: fake-key-123' } } },
    });
    const event = {
      userAttributes: [{ userId: 'u1' }],
      config: { restApiKey: 'fake-key-123', dataCenter: 'US-01' },
    } as BrazeDeleteUserEvent;

    await expect(processDeleteUsers(event)).rejects.toMatchObject({
      status: 401,
      destinationResponse: { status: 401, response: { message: 'Invalid API key: ******' } },
    });
  });
});
