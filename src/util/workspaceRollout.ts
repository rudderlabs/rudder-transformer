/**
 * Workspace-level rollout gates read from env vars.
 * Value: comma-separated workspace IDs, or 'ALL'. Unset or empty means disabled.
 */
export const getWorkspaceIdsFromEnv = (envKey: string): string[] =>
  process.env[envKey]
    ?.split(',')
    ?.map((s) => s.trim())
    ?.filter((s) => s) ?? [];

export const matchesWorkspace = (enabledWorkspaceIds: string[], workspaceId: string): boolean => {
  if (enabledWorkspaceIds.length === 0) {
    return false;
  }
  if (enabledWorkspaceIds.includes('ALL')) {
    return true;
  }
  return enabledWorkspaceIds.includes(workspaceId?.trim());
};

export const isWorkspaceEnabledByEnv = (envKey: string, workspaceId: string): boolean =>
  matchesWorkspace(getWorkspaceIdsFromEnv(envKey), workspaceId);
