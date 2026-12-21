export const authHeaderConstant =
  'OAuth oauth_consumer_key="qwe", oauth_nonce="V1kMh028kZLLhfeYozuL0B45Pcx6LvuW", oauth_signature="Di4cuoGv4PnCMMEeqfWTcqhvdwc%3D", oauth_signature_method="HMAC-SHA1", oauth_timestamp="1685603652", oauth_token="validAccessToken", oauth_version="1.0"';
export const destination = {
  Config: {
    accountId: JSON.stringify({ 'Dummy Name': '1234' }),
    audienceId: 'dummyId',
  },
  ID: 'xpixel-1234',
};

export const missingAccountIdDestination = {
  ...destination,
  Config: { audienceId: destination.Config.audienceId },
};

export const missingAudienceIdDestination = {
  ...destination,
  Config: { accountId: destination.Config.accountId },
};

export const generateMetadata = (jobId: number, userId?: string): any => {
  return {
    jobId,
    attemptNum: 1,
    userId: userId || 'default-userId',
    sourceId: 'default-sourceId',
    destinationId: 'default-destinationId',
    workspaceId: 'default-workspaceId',
    secret: {
      consumerKey: 'validConsumerKey',
      consumerSecret: 'validConsumerSecret',
      accessToken: 'validAccessToken',
      accessTokenSecret: 'validAccessTokenSecret',
    },
    dontBatch: false,
  };
};

export const hashEnabledDestination = {
  ...destination,
  Config: { ...destination.Config, enableHash: true },
};

export const normalizationEnabledForAll = {
  X_AUDIENCE_NORMALIZATION_ENABLED_WORKSPACE_IDS: 'ALL',
};

export const normalizationEnabledForWorkspace = {
  X_AUDIENCE_NORMALIZATION_ENABLED_WORKSPACE_IDS: 'some-other-workspaceId, default-workspaceId',
};

export const normalizationEnabledForOtherWorkspace = {
  X_AUDIENCE_NORMALIZATION_ENABLED_WORKSPACE_IDS: 'some-other-workspaceId',
};

export const buildRouterInput = (
  jobId: number,
  fields: Record<string, string>,
  eventDestination: Record<string, unknown>,
  action = 'insert',
) => ({
  destination: eventDestination,
  message: {
    type: 'record',
    action,
    fields,
    channel: 'sources',
    context: {},
    recordId: `${jobId}`,
  },
  metadata: generateMetadata(jobId),
});

export const buildRouterOutput = (
  jobIds: number[],
  operations: unknown[],
  eventDestination: Record<string, unknown>,
) => ({
  batched: true,
  batchedRequest: {
    version: '1',
    type: 'REST',
    method: 'POST',
    endpoint: 'https://ads-api.twitter.com/12/accounts/1234/custom_audiences/dummyId/users',
    headers: {
      Authorization: authHeaderConstant,
      'Content-Type': 'application/json',
    },
    params: {},
    body: {
      JSON: {},
      JSON_ARRAY: { batch: JSON.stringify(operations) },
      XML: {},
      FORM: {},
    },
    files: {},
  },
  destination: eventDestination,
  metadata: jobIds.map((jobId) => generateMetadata(jobId)),
  statusCode: 200,
});

export const buildRouterError = (
  jobId: number,
  error: string,
  eventDestination: Record<string, unknown>,
) => ({
  metadata: [generateMetadata(jobId)],
  destination: eventDestination,
  batched: false,
  statusCode: 400,
  error,
  statTags: {
    errorCategory: 'dataValidation',
    destinationId: 'default-destinationId',
    errorType: 'instrumentation',
    destType: 'X_AUDIENCE',
    module: 'destination',
    implementation: 'native',
    workspaceId: 'default-workspaceId',
    feature: 'router',
  },
});
