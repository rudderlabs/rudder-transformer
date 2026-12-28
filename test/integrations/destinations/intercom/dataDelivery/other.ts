import { authHeader1 } from '../maskedSecrets';
import { ProxyV1TestData } from '../../../testTypes';
import {
  generateMetadata,
  generateProxyV0Payload,
  generateProxyV1Payload,
} from '../../../testUtils';

const commonHeaders = {
  'Content-Type': 'application/json',
  Authorization: authHeader1,
  Accept: 'application/json',
  'Intercom-Version': '1.4',
  'User-Agent': 'RudderStack',
};

const createUserPayload = {
  email: 'test_1@test.com',
  phone: '9876543210',
  name: 'Test Name',
  signed_up_at: 1601493060,
  last_seen_user_agent: 'unknown',
  update_last_request_at: true,
  user_id: 'test_user_id_1',
  custom_attributes: {
    'address.city': 'Kolkata',
    'address.state': 'West Bengal',
  },
};

const commonRequestParameters = {
  JSON: createUserPayload,
  headers: commonHeaders,
};

export const failureMessage = (status: number, response: object) =>
  `[Intercom Response Handler] Request failed for destination intercom with status: ${status}. ${JSON.stringify(response)}`;

export const expectedStatTags = (errorType: string) => ({
  destType: 'INTERCOM',
  destinationId: 'default-destinationId',
  errorCategory: 'network',
  errorType,
  feature: 'dataDelivery',
  implementation: 'native',
  module: 'destination',
  workspaceId: 'default-workspaceId',
});

const metadataArray = [generateMetadata(1)];

const abortedFailures = [
  { status: 400, path: 'test5', code: 'parameter_invalid', message: 'Invalid parameter' },
  { status: 404, path: 'test6', code: 'not_found', message: 'User Not Found' },
  { status: 422, path: 'test7', code: 'data_invalid', message: 'Data is invalid' },
].map(({ status, path, code, message }) => ({
  status,
  endpoint: `https://api.intercom.io/users/${path}`,
  response: { type: 'error.list', request_id: `request${status}`, errors: [{ code, message }] },
}));

const errorResponses = {
  serviceUnavailable: {
    type: 'error.list',
    request_id: 'request127',
    errors: [
      {
        code: 'service_unavailable',
        message: 'Sorry, the API service is temporarily unavailable',
      },
    ],
  },
  clientError: {
    type: 'error.list',
    request_id: 'request128',
    errors: [{ code: 'client_error', message: 'Unknown server error' }],
  },
  serverTimeout: {
    type: 'error.list',
    request_id: 'request129',
    errors: [{ code: 'server_timeout', message: 'Server timed out when making request' }],
  },
};

export const otherScenariosV0 = [
  {
    id: 'intercom_v0_other_scenario_1',
    name: 'intercom',
    description: '[Proxy v0 API] :: Request Timeout Error Handling from Destination',
    successCriteria: 'Should return 500 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...commonRequestParameters,
          endpoint: 'https://api.intercom.io/users/test1',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 500,
        body: {
          output: {
            status: 500,
            message:
              '[Intercom Response Handler] Request failed for destination intercom with status: 408',
            destinationResponse: {
              response: {
                type: 'error.list',
                request_id: '000on04msi4jpk7d3u60',
                errors: [
                  {
                    code: 'Request Timeout',
                    message: 'The server would not wait any longer for the client',
                  },
                ],
              },
              status: 408,
            },
            statTags: expectedStatTags('retryable'),
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_2',
    name: 'intercom',
    description:
      '[Proxy v0 API] :: Scenario for testing Service Unavailable error from destination',
    successCriteria: 'Should return 503 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...commonRequestParameters,
          endpoint: 'https://api.intercom.io/users/test2',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 503,
        body: {
          output: {
            status: 503,
            message: failureMessage(503, errorResponses.serviceUnavailable),
            destinationResponse: { response: errorResponses.serviceUnavailable, status: 503 },
            statTags: expectedStatTags('retryable'),
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_3',
    name: 'intercom',
    description: '[Proxy v0 API] :: Scenario for testing Internal Server error from destination',
    successCriteria: 'Should return 500 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...commonRequestParameters,
          endpoint: 'https://api.intercom.io/users/test3',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 500,
        body: {
          output: {
            destinationResponse: { response: errorResponses.clientError, status: 500 },
            statTags: expectedStatTags('retryable'),
            message: failureMessage(500, errorResponses.clientError),
            status: 500,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_4',
    name: 'intercom',
    description: '[Proxy v0 API] :: Scenario for testing Gateway Time Out error from destination',
    successCriteria: 'Should return 504 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...commonRequestParameters,
          endpoint: 'https://api.intercom.io/users/test4',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 504,
        body: {
          output: {
            destinationResponse: { response: errorResponses.serverTimeout, status: 504 },
            statTags: expectedStatTags('retryable'),
            message: failureMessage(504, errorResponses.serverTimeout),
            status: 504,
          },
        },
      },
    },
  },
  ...abortedFailures.map(({ status, endpoint, response }) => ({
    id: `intercom_v0_aborted_${status}`,
    name: 'intercom',
    description: `[Proxy v0 API] :: Scenario for testing ${status} error from destination`,
    successCriteria: `Should return ${status} status code with aborted statTags`,
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({ ...commonRequestParameters, endpoint }),
        method: 'POST',
      },
    },
    output: {
      response: {
        // the v0 proxy endpoint answers 400 for a destination 404; output.status keeps the 404
        status: status === 404 ? 400 : status,
        body: {
          output: {
            status,
            message: failureMessage(status, response),
            destinationResponse: { response, status },
            statTags: expectedStatTags('aborted'),
          },
        },
      },
    },
  })),
];

export const otherScenariosV1: ProxyV1TestData[] = [
  {
    id: 'intercom_v1_other_scenario_1',
    name: 'intercom',
    description: '[Proxy v1 API] :: Request Timeout Error Handling from Destination',
    successCriteria: 'Should return 500 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...commonRequestParameters,
            endpoint: 'https://api.intercom.io/users/test1',
          },
          metadataArray,
        ),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            message:
              '[Intercom Response Handler] Request failed for destination intercom with status: 408',
            response: [
              {
                error: JSON.stringify({
                  type: 'error.list',
                  request_id: '000on04msi4jpk7d3u60',
                  errors: [
                    {
                      code: 'Request Timeout',
                      message: 'The server would not wait any longer for the client',
                    },
                  ],
                }),
                metadata: generateMetadata(1),
                statusCode: 500,
              },
            ],
            statTags: expectedStatTags('retryable'),
            status: 500,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_2',
    name: 'intercom',
    description:
      '[Proxy v1 API] :: Scenario for testing Service Unavailable error from destination',
    successCriteria: 'Should return 503 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...commonRequestParameters,
            endpoint: 'https://api.intercom.io/users/test2',
          },
          metadataArray,
        ),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            message: failureMessage(503, errorResponses.serviceUnavailable),
            response: [
              {
                error: JSON.stringify(errorResponses.serviceUnavailable),
                metadata: generateMetadata(1),
                statusCode: 503,
              },
            ],
            statTags: expectedStatTags('retryable'),
            status: 503,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_3',
    name: 'intercom',
    description: '[Proxy v1 API] :: Scenario for testing Internal Server error from destination',
    successCriteria: 'Should return 500 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...commonRequestParameters,
            endpoint: 'https://api.intercom.io/users/test3',
          },
          metadataArray,
        ),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            message: failureMessage(500, errorResponses.clientError),
            response: [
              {
                error: JSON.stringify(errorResponses.clientError),
                metadata: generateMetadata(1),
                statusCode: 500,
              },
            ],
            statTags: expectedStatTags('retryable'),
            status: 500,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_4',
    name: 'intercom',
    description: '[Proxy v1 API] :: Scenario for testing Gateway Time Out error from destination',
    successCriteria: 'Should return 504 status code with destination response',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...commonRequestParameters,
            endpoint: 'https://api.intercom.io/users/test4',
          },
          metadataArray,
        ),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            message: failureMessage(504, errorResponses.serverTimeout),
            response: [
              {
                error: JSON.stringify(errorResponses.serverTimeout),
                metadata: generateMetadata(1),
                statusCode: 504,
              },
            ],
            statTags: expectedStatTags('retryable'),
            status: 504,
          },
        },
      },
    },
  },
  ...abortedFailures.map(({ status, endpoint, response }) => ({
    id: `intercom_v1_aborted_${status}`,
    name: 'intercom',
    description: `[Proxy v1 API] :: Scenario for testing ${status} error from destination`,
    successCriteria: `Should return ${status} status code with aborted statTags`,
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload({ ...commonRequestParameters, endpoint }, metadataArray),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            status,
            message: failureMessage(status, response),
            response: [
              {
                error: JSON.stringify(response),
                metadata: generateMetadata(1),
                statusCode: status,
              },
            ],
            statTags: expectedStatTags('aborted'),
          },
        },
      },
    },
  })),
];
