import { authHeader1, authHeader2 } from '../maskedSecrets';
import {
  generateMetadata,
  generateProxyV0Payload,
  generateProxyV1Payload,
} from '../../../testUtils';
import { expectedStatTags, failureMessage } from './other';

const commonHeaders = {
  'Content-Type': 'application/json',
  Authorization: authHeader1,
  Accept: 'application/json',
  'Intercom-Version': '1.4',
  'User-Agent': 'RudderStack',
};

const unauthorizedResponseHeaders = {
  'Content-Type': 'application/json',
  Authorization: authHeader2,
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

const conflictUserPayload = {
  email: 'test_1@test.com',
  name: 'Rudder Labs',
  signed_up_at: 1601496060,
  last_seen_user_agent: 'unknown',
  update_last_request_at: true,
  user_id: 'test_user_id_2',
  custom_attributes: {
    'address.city': 'Kolkata',
    'address.state': 'West Bengal',
  },
};

const archivedConflictUserPayload = {
  ...conflictUserPayload,
  email: 'archived_contact@test.com',
  user_id: 'archived_test_user_id',
};

const updateUserPayload = {
  email: 'test_1@test.com',
  phone: '9876543211',
  name: 'Sample Name',
  signed_up_at: 1601493060,
  update_last_request_at: true,
  user_id: 'test_user_id_1',
  custom_attributes: {
    'address.city': 'Kolkata',
    'address.state': 'West Bengal',
  },
};

const createCompanyPayload = {
  company_id: 'rudderlabs',
  name: 'RudderStack',
  website: 'www.rudderstack.com',
  plan: 'enterprise',
  size: 500,
  industry: 'CDP',
  custom_attributes: { isOpenSource: true },
};

const sendMessagePayload = {
  from: {
    type: 'user',
    id: 'id@1',
  },
  body: 'heyy, how are you',
  referer: 'https://twitter.com/bob',
};

const createUserRequestParameters = {
  JSON: createUserPayload,
  headers: commonHeaders,
};

const updateUserRequestParameters = {
  JSON: updateUserPayload,
  headers: commonHeaders,
};

const createCompanyRequestParameters = {
  JSON: createCompanyPayload,
  headers: commonHeaders,
};

const sendMessageRequestParameters = {
  JSON: sendMessagePayload,
  headers: commonHeaders,
};

const metadataArray = [generateMetadata(1)];

const errorResponses = {
  unauthorized: {
    type: 'error.list',
    request_id: 'request123',
    errors: [{ code: 'unauthorized', message: 'Access Token Invalid' }],
  },
  parameterInvalid: {
    type: 'error.list',
    request_id: 'request_1',
    errors: [
      { code: 'parameter_invalid', message: "Custom attribute 'isOpenSource' does not exist" },
    ],
  },
  apiPlanRestricted: {
    type: 'error.list',
    request_id: 'request124',
    errors: [{ code: 'api_plan_restricted', message: 'Active subscription needed.' }],
  },
  rateLimitExceeded: {
    type: 'error.list',
    request_id: 'request125',
    errors: [
      {
        code: 'rate_limit_exceeded',
        message: 'The rate limit for the App has been exceeded',
      },
    ],
  },
  archivedContactConflict: {
    type: 'error.list',
    request_id: 'archived_request_126',
    errors: [
      {
        code: 'conflict',
        message: 'An archived contact matching those details already exists with id=test1',
      },
    ],
  },
  mediaTypeNotAcceptable: {
    errors: [
      {
        code: 'media_type_not_acceptable',
        message: 'The Accept header should send a media type of application/json',
      },
    ],
    type: 'error.list',
  },
};

export const testScenariosForV0API = [
  {
    id: 'intercom_v0_other_scenario_1',
    name: 'intercom',
    description:
      '[Proxy v0 API] :: Scenario to test Invalid Credentials Handling during Destination Authentication',
    successCriteria: 'Should return 401 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...createUserRequestParameters,
          headers: unauthorizedResponseHeaders,
          endpoint: 'https://api.intercom.io/users/test1',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 401,
        body: {
          output: {
            destinationResponse: { response: errorResponses.unauthorized, status: 401 },
            statTags: expectedStatTags('aborted'),
            message: failureMessage(401, errorResponses.unauthorized),
            status: 401,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_2',
    name: 'intercom',
    description:
      '[Proxy v0 API] :: Scenario to test Malformed Payload Response Handling from Destination',
    successCriteria: 'Should return 401 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...createCompanyRequestParameters,
          endpoint: 'https://api.eu.intercom.io/companies',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 401,
        body: {
          output: {
            destinationResponse: { response: errorResponses.parameterInvalid, status: 401 },
            statTags: expectedStatTags('aborted'),
            message: failureMessage(401, errorResponses.parameterInvalid),
            status: 401,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_3',
    name: 'intercom',
    description:
      '[Proxy v0 API] :: Scenario to test Plan-Restricted Response Handling from Destination',
    successCriteria: 'Should return 403 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...sendMessageRequestParameters,
          endpoint: 'https://api.intercom.io/messages',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 403,
        body: {
          output: {
            destinationResponse: { response: errorResponses.apiPlanRestricted, status: 403 },
            statTags: expectedStatTags('aborted'),
            message: failureMessage(403, errorResponses.apiPlanRestricted),
            status: 403,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_4',
    name: 'intercom',
    description: '[Proxy v0 API] :: Scenario to test Rate Limit Exceeded Handling from Destination',
    successCriteria: 'Should return 429 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          ...updateUserRequestParameters,
          endpoint: 'https://api.intercom.io/users/test1',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 429,
        body: {
          output: {
            destinationResponse: { response: errorResponses.rateLimitExceeded, status: 429 },
            statTags: expectedStatTags('throttled'),
            message: failureMessage(429, errorResponses.rateLimitExceeded),
            status: 429,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_5',
    name: 'intercom',
    description: '[Proxy v0 API] :: Scenario to test Conflict User Handling from Destination',
    successCriteria: 'Should return 500 status code with retryable error for 409 conflict',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          JSON: conflictUserPayload,
          headers: {
            ...commonHeaders,
            'Intercom-Version': '2.10',
          },
          endpoint: 'https://api.intercom.io/contacts',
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
              '[Intercom Response Handler] Request failed for destination intercom with status: 409. {"type":"error.list","request_id":"request126","errors":[{"code":"conflict","message":"A contact matching those details already exists with id=test1"}]}',
            destinationResponse: {
              response: {
                type: 'error.list',
                request_id: 'request126',
                errors: [
                  {
                    code: 'conflict',
                    message: 'A contact matching those details already exists with id=test1',
                  },
                ],
              },
              status: 409,
            },
            statTags: {
              destType: 'INTERCOM',
              destinationId: 'default-destinationId',
              errorCategory: 'network',
              errorType: 'retryable',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'default-workspaceId',
            },
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_archived_contact_conflict',
    name: 'intercom',
    description:
      '[Proxy v0 API] :: Scenario to test Archived Contact Conflict Handling from Destination',
    successCriteria: 'Should return 409 status code without a retryable error',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          JSON: archivedConflictUserPayload,
          headers: {
            ...commonHeaders,
            'Intercom-Version': '2.10',
          },
          endpoint: 'https://api.intercom.io/contacts',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 409,
        body: {
          output: {
            destinationResponse: { response: errorResponses.archivedContactConflict, status: 409 },
            statTags: expectedStatTags('aborted'),
            message: failureMessage(409, errorResponses.archivedContactConflict),
            status: 409,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v0_other_scenario_6',
    name: 'intercom',
    description: '[Proxy v0 API] :: Scenario to test Unsupported Media Handling from Destination',
    successCriteria: 'Should return 406 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: generateProxyV0Payload({
          JSON: createUserPayload,
          headers: {
            ...commonHeaders,
            'Intercom-Version': '2.10',
          },
          endpoint: 'https://api.intercom.io/users',
        }),
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 406,
        body: {
          output: {
            destinationResponse: { response: errorResponses.mediaTypeNotAcceptable, status: 406 },
            statTags: expectedStatTags('aborted'),
            message: failureMessage(406, errorResponses.mediaTypeNotAcceptable),
            status: 406,
          },
        },
      },
    },
  },
];

export const testScenariosForV1API = [
  {
    id: 'intercom_v1_other_scenario_1',
    name: 'intercom',
    description:
      '[Proxy v1 API] :: Scenario to test Invalid Credentials Handling during Destination Authentication',
    successCriteria: 'Should return 401 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...createUserRequestParameters,
            headers: unauthorizedResponseHeaders,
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
            message: failureMessage(401, errorResponses.unauthorized),
            response: [
              {
                error: JSON.stringify(errorResponses.unauthorized),
                metadata: generateMetadata(1),
                statusCode: 401,
              },
            ],
            statTags: expectedStatTags('aborted'),
            status: 401,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_2',
    name: 'intercom',
    description:
      '[Proxy v1 API] :: Scenario to test Malformed Payload Response Handling from Destination',
    successCriteria: 'Should return 401 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...createCompanyRequestParameters,
            endpoint: 'https://api.eu.intercom.io/companies',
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
            message: failureMessage(401, errorResponses.parameterInvalid),
            response: [
              {
                error: JSON.stringify(errorResponses.parameterInvalid),
                metadata: generateMetadata(1),
                statusCode: 401,
              },
            ],
            statTags: expectedStatTags('aborted'),
            status: 401,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_3',
    name: 'intercom',
    description:
      '[Proxy v1 API] :: Scenario to test Plan-Restricted Response Handling from Destination',
    successCriteria: 'Should return 403 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...sendMessageRequestParameters,
            endpoint: 'https://api.intercom.io/messages',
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
            message: failureMessage(403, errorResponses.apiPlanRestricted),
            response: [
              {
                error: JSON.stringify(errorResponses.apiPlanRestricted),
                metadata: generateMetadata(1),
                statusCode: 403,
              },
            ],
            statTags: expectedStatTags('aborted'),
            status: 403,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_4',
    name: 'intercom',
    description: '[Proxy v1 API] :: Scenario to test Rate Limit Exceeded Handling from Destination',
    successCriteria: 'Should return 429 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            ...updateUserRequestParameters,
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
            message: failureMessage(429, errorResponses.rateLimitExceeded),
            response: [
              {
                error: JSON.stringify(errorResponses.rateLimitExceeded),
                metadata: generateMetadata(1),
                statusCode: 429,
              },
            ],
            statTags: expectedStatTags('throttled'),
            status: 429,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_5',
    name: 'intercom',
    description: '[Proxy v1 API] :: Scenario to test Conflict User Handling from Destination',
    successCriteria: 'Should return 500 status code with retryable error for 409 conflict',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            JSON: conflictUserPayload,
            headers: {
              ...commonHeaders,
              'Intercom-Version': '2.10',
            },
            endpoint: 'https://api.intercom.io/contacts',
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
              '[Intercom Response Handler] Request failed for destination intercom with status: 409. {"type":"error.list","request_id":"request126","errors":[{"code":"conflict","message":"A contact matching those details already exists with id=test1"}]}',
            response: [
              {
                error: JSON.stringify({
                  type: 'error.list',
                  request_id: 'request126',
                  errors: [
                    {
                      code: 'conflict',
                      message: 'A contact matching those details already exists with id=test1',
                    },
                  ],
                }),
                metadata: generateMetadata(1),
                statusCode: 500,
              },
            ],
            statTags: {
              destType: 'INTERCOM',
              destinationId: 'default-destinationId',
              errorCategory: 'network',
              errorType: 'retryable',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'default-workspaceId',
            },
            status: 500,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_archived_contact_conflict',
    name: 'intercom',
    description:
      '[Proxy v1 API] :: Scenario to test Archived Contact Conflict Handling from Destination',
    successCriteria: 'Should return output status 409 without a retryable error',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            JSON: archivedConflictUserPayload,
            headers: {
              ...commonHeaders,
              'Intercom-Version': '2.10',
            },
            endpoint: 'https://api.intercom.io/contacts',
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
            message: failureMessage(409, errorResponses.archivedContactConflict),
            response: [
              {
                error: JSON.stringify(errorResponses.archivedContactConflict),
                metadata: generateMetadata(1),
                statusCode: 409,
              },
            ],
            statTags: expectedStatTags('aborted'),
            status: 409,
          },
        },
      },
    },
  },
  {
    id: 'intercom_v1_other_scenario_6',
    name: 'intercom',
    description: '[Proxy v1 API] :: Scenario to test Unsupported Media Handling from Destination',
    successCriteria: 'Should return 406 status code with error message',
    scenario: 'Business',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v1',
    input: {
      request: {
        body: generateProxyV1Payload(
          {
            JSON: createUserPayload,
            headers: {
              ...commonHeaders,
              'Intercom-Version': '2.10',
            },
            endpoint: 'https://api.intercom.io/users',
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
            message: failureMessage(406, errorResponses.mediaTypeNotAcceptable),
            response: [
              {
                error: JSON.stringify(errorResponses.mediaTypeNotAcceptable),
                metadata: generateMetadata(1),
                statusCode: 406,
              },
            ],
            statTags: expectedStatTags('aborted'),
            status: 406,
          },
        },
      },
    },
  },
];
