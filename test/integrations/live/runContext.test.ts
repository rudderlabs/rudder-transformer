import { format } from 'util';
import { AxiosError, AxiosHeaders } from 'axios';
import { RunContextImpl } from './runContext';

describe('RunContextImpl.runCleanups', () => {
  afterEach(() => jest.restoreAllMocks());

  test('logs a failed cleanup without the request credentials and runs the rest', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = new RunContextImpl({ liveSecret: { authType: 'apiKey', config: {} } });
    const otherCleanup = jest.fn();
    ctx.addCleanup(otherCleanup);
    ctx.addCleanup(() => {
      throw new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', {
        headers: new AxiosHeaders({ Authorization: 'Bearer fake-key' }),
        auth: { username: 'fake-id', password: 'fake-key' },
      });
    });

    await ctx.runCleanups();

    const logged = consoleError.mock.calls.map((args) => format(...args)).join('\n');
    expect(logged).toContain('Request failed with status code 401');
    expect(logged).not.toContain('fake-key');
    expect(otherCleanup).toHaveBeenCalledTimes(1);
  });
});
