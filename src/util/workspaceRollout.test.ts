import { getWorkspaceIdsFromEnv, isWorkspaceEnabledByEnv } from './workspaceRollout';

const ENV_KEY = 'TEST_ROLLOUT_ENABLED_WORKSPACE_IDS';

describe('workspaceRollout', () => {
  const cases = [
    { name: 'unset', value: undefined, workspaceId: 'ws-1', expected: false },
    { name: 'empty', value: '', workspaceId: 'ws-1', expected: false },
    { name: 'ALL', value: 'ALL', workspaceId: 'ws-1', expected: true },
    { name: 'listed with spaces', value: ' ws-2 , ws-1 ', workspaceId: 'ws-1', expected: true },
    { name: 'not listed', value: 'ws-2,ws-3', workspaceId: 'ws-1', expected: false },
  ];

  afterEach(() => {
    delete process.env[ENV_KEY];
  });

  it.each(cases)('isWorkspaceEnabledByEnv: $name', ({ value, workspaceId, expected }) => {
    if (value !== undefined) {
      process.env[ENV_KEY] = value;
    }
    expect(isWorkspaceEnabledByEnv(ENV_KEY, workspaceId)).toBe(expected);
  });

  it('getWorkspaceIdsFromEnv trims and drops empty entries', () => {
    process.env[ENV_KEY] = ' ws-1 ,, ws-2,';
    expect(getWorkspaceIdsFromEnv(ENV_KEY)).toEqual(['ws-1', 'ws-2']);
  });
});
