import { authHeader1, secret1, secret2 } from './maskedSecrets';

// Shared compact fixtures for configured Track and non-Track regression cases.
const destination = {
  ID: '1iuTZs6eEZVMm6GjRBe6bNShaL3',
  Name: 'MoEngage Testing',
  DestinationDefinition: {
    ID: '1iu4802Tx27kNC4KNYYou6D8jzL',
    Name: 'MOENGAGE',
    DisplayName: 'MoEngage',
    Config: {
      destConfig: { defaultConfig: ['apiId', 'apiKey', 'region'] },
      excludeKeys: [],
      includeKeys: [],
      supportedSourceTypes: ['web', 'cloud', 'warehouse'],
    },
  },
  Config: { apiId: secret1, apiKey: secret2, region: 'US' },
  Enabled: true,
  Transformations: [],
  IsProcessorEnabled: true,
};

const configuredDestination = (config: Record<string, unknown> = {}) => ({
  ...destination,
  Config: { ...destination.Config, ...config },
});

export const trackMessage = (properties: Record<string, unknown>) => ({
  type: 'track',
  event: 'Order Completed',
  userId: 'user-1',
  messageId: 'not-a-deduplication-fallback',
  properties,
});

export const processorInput = (message: Record<string, unknown>, config = {}) => ({
  request: {
    method: 'POST',
    body: [{ message, destination: configuredDestination(config) }],
  },
  pathSuffix: '',
});

const request = (json: Record<string, unknown>, endpointPath = 'event') => ({
  version: '1',
  type: 'REST',
  method: 'POST',
  endpoint: `https://api-01.moengage.com/v1/${endpointPath}/${secret1}`,
  endpointPath,
  headers: {
    'Content-Type': 'application/json',
    'MOE-APPKEY': secret1,
    Authorization: authHeader1,
  },
  params: {},
  body: { JSON: json, JSON_ARRAY: {}, XML: {}, FORM: {} },
  files: {},
  userId: 'user-1',
});

export const processorOutput = (json: Record<string, unknown>, endpointPath = 'event') => ({
  response: {
    status: 200,
    body: [{ output: request(json, endpointPath), statusCode: 200 }],
  },
});

export const routerInput = (
  message: Record<string, unknown>,
  config: Record<string, unknown>,
  sourceType = 'web',
) => ({
  request: {
    method: 'POST',
    body: {
      input: [
        {
          message,
          metadata: { jobId: 1, userId: 'u1', sourceType },
          destination: configuredDestination(config),
        },
      ],
      destType: 'moengage',
    },
  },
});

export const routerOutput = (
  json: Record<string, unknown>,
  config: Record<string, unknown>,
  sourceType = 'web',
) => ({
  response: {
    status: 200,
    body: {
      output: [
        {
          batchedRequest: request(json),
          metadata: [{ jobId: 1, userId: 'u1', sourceType }],
          batched: false,
          statusCode: 200,
          destination: configuredDestination(config),
        },
      ],
    },
  },
});
