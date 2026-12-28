import { authHeader1, secret1, authHeader4, secret4 } from '../maskedSecrets';
import { Destination } from '../../../../../src/types';
import {
  generateMetadata,
  transformResultBuilder,
  generateSimplifiedIdentifyPayload,
} from '../../../testUtils';

const v1Config = {
  apiKey: secret4,
  apiVersion: 'v1',
  appId: '9e9cdea1-78fa-4829-a9b2-5d7f7e96d1a0',
  collectContext: false,
};

const v2Config = {
  apiKey: secret1,
  apiVersion: 'v2',
  apiServer: 'standard',
  sendAnonymousId: false,
};

const v2Headers = {
  Accept: 'application/json',
  Authorization: authHeader1,
  'Content-Type': 'application/json',
  'Intercom-Version': '2.10',
  'User-Agent': 'RudderStack',
};

const v1Headers = {
  'Content-Type': 'application/json',
  Authorization: authHeader4,
  Accept: 'application/json',
  'Intercom-Version': '1.4',
  'User-Agent': 'RudderStack',
};

const destination: Destination = {
  ID: '123',
  Name: 'intercom',
  DestinationDefinition: {
    ID: '123',
    Name: 'INTERCOM',
    DisplayName: 'Intercom',
    Config: {},
  },
  Config: {},
  Enabled: true,
  WorkspaceID: '123',
  Transformations: [],
};

const v1Destination = { ...destination, Config: v1Config };
const v2Destination = { ...destination, Config: v2Config };
// apiVersion intentionally omitted: the destination falls back to v2
const noVersionDestination = {
  ...destination,
  Config: {
    apiKey: secret4,
    appId: '9e9cdea1-78fa-4829-a9b2-5d7f7e96d1a0',
    collectContext: false,
  },
};

const user1Traits = {
  age: 23,
  ownerId: '13',
  firstName: 'Test',
  lastName: 'Rudderlabs',
  phone: '+91 9999999999',
  address: 'california usa',
  email: 'test@rudderlabs.com',
  lastSeenAt: '2023-11-10T14:42:44.724Z',
};

const user2Traits = {
  age: 32,
  ownerId: '14',
  firstName: 'Test',
  lastName: 'RudderStack',
  phone: '+91 9299999999',
  email: 'test+2@rudderlabs.com',
};

const user3Traits = {
  owner_id: 13,
  name: 'Test Rudderlabs',
  phone: '+91 9999999999',
  email: 'test@rudderlabs.com',
  custom_attributes: {
    ca1: 'value1',
    ca2: 'value2',
  },
};

const user4Traits = {
  key1: 'value1',
  name: 'Test Name',
  firstName: 'Test',
  lastName: 'Name',
  phone: '9876543210',
  userId: 'test_user_id_1',
  email: 'test_1@test.com',
  createdAt: '2020-09-30T19:11:00.337Z',
  anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  address: {
    city: 'Kolkata',
    state: 'West Bengal',
  },
  originalArray: [
    {
      nested_field: 'nested value',
      tags: ['tag_1', 'tag_2', 'tag_3'],
    },
    {
      nested_field: 'nested value',
      tags: ['tag_1'],
    },
    {
      nested_field: 'nested value',
    },
  ],
};

const user5Traits = {
  firstName: 'Test',
  lastName: 'Name',
  key1: 'value1',
  phone: '9876543210',
  email: 'test_1@test.com',
  createdAt: '2020-09-30T19:11:00.337Z',
  anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
};

const user6Traits = {
  lastName: 'Name',
  key1: 'value1',
  phone: '9876543210',
  email: 'test_1@test.com',
  createdAt: '2020-09-30T19:11:00.337Z',
  anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  company: {
    key1: 'value1',
    name: 'Test Comp',
    id: 'company_id',
    industry: 'test industry',
    key2: {
      a: 'a',
    },
    key3: [1, 2, 3],
  },
};

const expectedUser1Traits = {
  owner_id: 13,
  external_id: 'user@1',
  last_seen_at: 1699627364,
  name: 'Test Rudderlabs',
  phone: '+91 9999999999',
  email: 'test@rudderlabs.com',
  custom_attributes: {
    age: 23,
    address: 'california usa',
  },
};

const expectedUser2Traits = {
  owner_id: 14,
  external_id: 'user@2',
  name: 'Test RudderStack',
  phone: '+91 9299999999',
  email: 'test+2@rudderlabs.com',
  custom_attributes: {
    age: 32,
  },
};

const expectedUser3Traits = {
  owner_id: 13,
  user_id: 'user@1',
  name: 'Test Rudderlabs',
  phone: '+91 9999999999',
  email: 'test@rudderlabs.com',
  custom_attributes: {
    ca1: 'value1',
    ca2: 'value2',
  },
};

const expectedUser4Traits = {
  name: 'Test Name',
  phone: '9876543210',
  email: 'test_1@test.com',
  signed_up_at: 1601493060,
  user_id: 'test_user_id_1',
  last_seen_user_agent: 'unknown',
  custom_attributes: {
    key1: 'value1',
    'address.city': 'Kolkata',
    'address.state': 'West Bengal',
    'originalArray[0].nested_field': 'nested value',
    'originalArray[0].tags[0]': 'tag_1',
    'originalArray[0].tags[1]': 'tag_2',
    'originalArray[0].tags[2]': 'tag_3',
    'originalArray[1].nested_field': 'nested value',
    'originalArray[1].tags[0]': 'tag_1',
    'originalArray[2].nested_field': 'nested value',
    anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  },
  update_last_request_at: true,
};

const expectedUser5Traits = {
  name: 'Test Name',
  phone: '9876543210',
  email: 'test_1@test.com',
  signed_up_at: 1601493060,
  update_last_request_at: true,
  last_seen_user_agent: 'unknown',
  custom_attributes: {
    key1: 'value1',
    anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  },
};

const expectedUser6Traits = {
  name: 'Name',
  phone: '9876543210',
  email: 'test_1@test.com',
  signed_up_at: 1601493060,
  last_seen_user_agent: 'unknown',
  update_last_request_at: true,
  custom_attributes: {
    key1: 'value1',
    anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  },
  companies: [
    {
      name: 'Test Comp',
      industry: 'test industry',
      company_id: 'company_id',
      custom_attributes: {
        key1: 'value1',
        key2: JSON.stringify({ a: 'a' }),
        key3: '[1,2,3]',
      },
    },
  ],
};

const expectedUser7Traits = {
  custom_attributes: {
    anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
    key1: 'value1',
  },
  email: 'test_1@test.com',
  name: 'Test Name',
  phone: '9876543210',
  signed_up_at: 1601493060,
};

// user4Traits as sent by v2: external_id instead of user_id, '_'-flattened custom attributes
const expectedUser4TraitsV2 = {
  name: 'Test Name',
  phone: '9876543210',
  email: 'test_1@test.com',
  signed_up_at: 1601493060,
  external_id: 'test_user_id_1',
  custom_attributes: {
    key1: 'value1',
    address_city: 'Kolkata',
    address_state: 'West Bengal',
    'originalArray[0]_nested_field': 'nested value',
    'originalArray[0]_tags[0]': 'tag_1',
    'originalArray[0]_tags[1]': 'tag_2',
    'originalArray[0]_tags[2]': 'tag_3',
    'originalArray[1]_nested_field': 'nested value',
    'originalArray[1]_tags[0]': 'tag_1',
    'originalArray[2]_nested_field': 'nested value',
    anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
  },
};

const timestamp = '2023-11-22T10:12:44.757+05:30';
const originalTimestamp = '2023-11-10T14:42:44.724Z';

const v2Endpoint = 'https://api.intercom.io/contacts';
const v1Endpoint = 'https://api.intercom.io/users';

// rETL message where the identifier is mapped as external_id (no user_id trait)
const rETLExternalIdMessage = (externalId: string, email: string | null) => ({
  userId: externalId,
  context: {
    externalId: [{ id: externalId, type: 'INTERCOM-customer', identifierType: 'external_id' }],
    mappedToDestination: 'true',
    traits: { external_id: externalId },
  },
  integrations: { INTERCOM: { lookup: 'external_id' } },
  traits: {
    custom_attributes: { key1: 'value1', key2: 'value2' },
    email,
    external_id: externalId,
    phone: '+91 9999999999',
  },
  type: 'identify',
  timestamp,
  originalTimestamp,
});

export const identifyTestData = [
  {
    id: 'intercom-identify-test-1',
    name: 'intercom',
    description: 'V2 version : Create customer with email as lookup field',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: generateSimplifiedIdentifyPayload({
              userId: 'user@1',
              context: {
                traits: user1Traits,
              },
              timestamp,
              originalTimestamp,
            }),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: v2Headers,
              JSON: expectedUser1Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-2',
    name: 'intercom',
    description: 'V2 version : Update customer with email as lookup field',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: generateSimplifiedIdentifyPayload({
              userId: 'user@2',
              context: {
                traits: user2Traits,
              },
              timestamp,
              originalTimestamp,
            }),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/7070129940741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: expectedUser2Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-3',
    name: 'intercom',
    description: 'V2 version : user_id set as identifier in rETL flow along with email',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: 'user@1',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                mappedToDestination: 'true',
              },
              traits: user3Traits,
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: v2Headers,
              method: 'POST',
              JSON: expectedUser3Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-4',
    name: 'intercom',
    description: 'V1 version : successful identify call with nested custom attributes',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user4Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: expectedUser4Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-5',
    name: 'intercom',
    description:
      'V1 version : successful identify call with name built from firstName and lastName',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user5Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: expectedUser5Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-6',
    name: 'intercom',
    description: 'V1 version : successful identify call with name from lastName only',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: { ...user5Traits, firstName: undefined },
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: { ...expectedUser5Traits, name: 'Name' },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-7',
    name: 'intercom',
    description: 'V1 version : successful identify call with name from firstName only',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: { ...user5Traits, lastName: undefined },
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: { ...expectedUser5Traits, name: 'Test' },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-8',
    name: 'intercom',
    description: 'V1 version : successful identify call with a company that has an id',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user6Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: expectedUser6Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-9',
    name: 'intercom',
    description: 'V1 version : successful identify call with a company without id',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: {
                  ...user6Traits,
                  company: {
                    name: 'Test Comp',
                    industry: 'test industry',
                    key1: 'value1',
                    key2: null,
                    key3: ['value1', 'value2'],
                    key4: {
                      foo: 'bar',
                    },
                  },
                },
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: {
                ...expectedUser6Traits,
                companies: [
                  {
                    ...expectedUser6Traits.companies[0],
                    custom_attributes: {
                      key1: 'value1',
                      key3: JSON.stringify(['value1', 'value2']),
                      key4: JSON.stringify({ foo: 'bar' }),
                    },
                    company_id: 'c0277b5c814453e5135f515f943d085a',
                  },
                ],
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-10',
    name: 'intercom',
    description:
      'V1 version : successful identify call without firstName and with a company without name',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: {
                  ...user5Traits,
                  firstName: undefined,
                  company: {
                    industry: 'test industry',
                    key1: 'value1',
                    key2: null,
                  },
                },
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: { ...expectedUser5Traits, companies: [], name: 'Name' },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-11',
    name: 'intercom',
    description:
      'No Version : Successful identify call to create user without giving apiVersion in configuration (defaults to v2)',
    scenario: 'Business',
    successCriteria:
      'Destination should default to v2 apiVersion when it is not set, search finds no contact, and response should contain v2 create contact payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: noVersionDestination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user4Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: { ...v2Headers, Authorization: authHeader4 },
              method: 'POST',
              JSON: expectedUser4TraitsV2,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-12',
    name: 'intercom',
    description:
      'No Version : Successful identify call to create user without giving apiVersion in configuration (defaults to v2)',
    scenario: 'Business',
    successCriteria:
      'Destination should default to v2 apiVersion when it is not set, search finds no contact, and response should contain v2 create contact payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: noVersionDestination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user5Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: { ...v2Headers, Authorization: authHeader4 },
              method: 'POST',
              JSON: expectedUser7Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-13',
    name: 'intercom',
    description:
      'No Version : Successful identify call to update user without giving apiVersion in configuration (defaults to v2)',
    scenario: 'Business',
    successCriteria:
      'Destination should default to v2 apiVersion when it is not set, search finds an existing contact, and response should contain v2 update contact payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: noVersionDestination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: { ...user5Traits, firstName: undefined, email: 'test_3@test.com' },
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/7070129940741e45d041`,
              headers: { ...v2Headers, Authorization: authHeader4 },
              method: 'PUT',
              JSON: { ...expectedUser7Traits, email: 'test_3@test.com', name: 'Name' },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-14',
    name: 'intercom',
    description:
      'V1 version : Successful identify call to update user with sendAnonymousId configuration set to true',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits and userId should be equal to anonymousId',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              anonymousId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              context: {
                traits: user5Traits,
                userAgent: 'unknown',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '58b21c2d-f8d5-4410-a2d0-b268a26b7e33',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: expectedUser5Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-15',
    name: 'intercom',
    description: 'V1 version : user_id set as identifier in rETL flow along with email',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain create user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: '10156',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                mappedToDestination: 'true',
                traits: user5Traits,
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v1Endpoint,
              headers: v1Headers,
              method: 'POST',
              JSON: {
                ...user5Traits,
                user_id: '10156',
                name: 'Test Name',
                update_last_request_at: true,
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-16',
    name: 'intercom',
    description: 'V2 version : Update contact with external_id as lookup field',
    scenario: 'Business',
    successCriteria:
      'Response status code should be 200 and response should contain update user payload with all traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: '10156',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                traits: { ...user5Traits, external_id: '10156' },
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
              integrations: {
                INTERCOM: {
                  lookup: 'external_id',
                },
              },
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/7070129940741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: expectedUser7Traits,
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-17',
    name: 'intercom',
    description:
      'V2 version : user_id set as identifier in rETL flow and that user_id is not present on intercom',
    scenario: 'Business',
    successCriteria:
      'Response should contain create user payload with post method and with both user_id and external_id in the body along with other traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: 'user@1',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                mappedToDestination: 'true',
              },
              traits: {
                custom_attributes: {
                  key1: 'value1',
                  key2: 'value2',
                },
                name: 'Test Name',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            metadata: {
              attemptNum: 1,
              destinationId: 'default-destinationId',
              dontBatch: false,
              jobId: 1,
              secret: {
                accessToken: 'commonAccessToken',
              },
              sourceId: 'default-sourceId',
              userId: 'default-userId',
              workspaceId: 'default-workspaceId',
            },
            output: {
              body: {
                FORM: {},
                JSON: {
                  custom_attributes: {
                    key1: 'value1',
                    key2: 'value2',
                  },
                  external_id: 'user@1',
                  name: 'Test Name',
                  user_id: 'user@1',
                },
                JSON_ARRAY: {},
                XML: {},
              },
              endpoint: 'https://api.intercom.io/contacts',
              files: {},
              headers: {
                Accept: 'application/json',
                Authorization: 'Bearer intercom1',
                'Content-Type': 'application/json',
                'Intercom-Version': '2.10',
                'User-Agent': 'RudderStack',
              },
              method: 'POST',
              params: {},
              type: 'REST',
              userId: '',
              version: '1',
            },
            statusCode: 200,
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-18',
    name: 'intercom',
    description:
      'V2 version : user_id set as identifier in rETL flow and that user_id is present on intercom',
    scenario: 'Business',
    successCriteria:
      'Response should contain update user payload with put method and with both user_id and external_id in the body along with other traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: 'user@2',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                mappedToDestination: 'true',
              },
              traits: {
                custom_attributes: {
                  key1: 'value1',
                  key2: 'value2',
                },
                name: 'Test Name',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            metadata: {
              attemptNum: 1,
              destinationId: 'default-destinationId',
              dontBatch: false,
              jobId: 1,
              secret: {
                accessToken: 'commonAccessToken',
              },
              sourceId: 'default-sourceId',
              userId: 'default-userId',
              workspaceId: 'default-workspaceId',
            },
            output: {
              body: {
                FORM: {},
                JSON: {
                  custom_attributes: {
                    key1: 'value1',
                    key2: 'value2',
                  },
                  external_id: 'user@2',
                  name: 'Test Name',
                  user_id: 'user@2',
                },
                JSON_ARRAY: {},
                XML: {},
              },
              endpoint: 'https://api.intercom.io/contacts/70701240741e45d040',
              files: {},
              headers: {
                Accept: 'application/json',
                Authorization: 'Bearer intercom1',
                'Content-Type': 'application/json',
                'Intercom-Version': '2.10',
                'User-Agent': 'RudderStack',
              },
              method: 'PUT',
              params: {},
              type: 'REST',
              userId: '',
              version: '1',
            },
            statusCode: 200,
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-19',
    name: 'intercom',
    description: 'V1 version : user_id set as identifier in rETL flow',
    scenario: 'Business',
    successCriteria:
      'Response should contain create user payload with post method and with only user_id in the body along with other traits',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v1Destination,
            message: {
              context: {
                externalId: [
                  {
                    id: 'user@2',
                    type: 'INTERCOM-customer',
                    identifierType: 'user_id',
                  },
                ],
                mappedToDestination: 'true',
              },
              traits: {
                custom_attributes: {
                  key1: 'value1',
                  key2: 'value2',
                },
                name: 'Test Name',
              },
              type: 'identify',
              timestamp,
              originalTimestamp,
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            metadata: {
              attemptNum: 1,
              destinationId: 'default-destinationId',
              dontBatch: false,
              jobId: 1,
              secret: {
                accessToken: 'commonAccessToken',
              },
              sourceId: 'default-sourceId',
              userId: 'default-userId',
              workspaceId: 'default-workspaceId',
            },
            output: {
              body: {
                FORM: {},
                JSON: {
                  update_last_request_at: true,
                  name: 'Test Name',
                  user_id: 'user@2',
                },
                JSON_ARRAY: {},
                XML: {},
              },
              endpoint: 'https://api.intercom.io/users',
              files: {},
              headers: {
                Accept: 'application/json',
                Authorization: 'Bearer intercom4',
                'Content-Type': 'application/json',
                'Intercom-Version': '1.4',
                'User-Agent': 'RudderStack',
              },
              method: 'POST',
              params: {},
              type: 'REST',
              userId: '',
              version: '1',
            },
            statusCode: 200,
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-20',
    name: 'intercom',
    description:
      'V2 version : external_id set as identifier in rETL flow without email and that external_id is not present on intercom',
    scenario: 'Business',
    successCriteria:
      'Response should contain create user payload with post method and the mapped external_id in the body',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@1', null),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: v2Headers,
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                external_id: 'user@1',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-21',
    name: 'intercom',
    description:
      'V2 version : external_id set as identifier in rETL flow without email and that external_id is present on intercom',
    scenario: 'Business',
    successCriteria:
      'Response should contain update user payload with put method and the mapped external_id in the body',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@2', null),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/70701240741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                external_id: 'user@2',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-22',
    name: 'intercom',
    description: 'V2 version : external_id set as identifier in rETL flow along with email',
    scenario: 'Business',
    successCriteria:
      'Contact found by external_id: response should update it with both email and external_id',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@2', 'test+2@rudderlabs.com'),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/70701240741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'test+2@rudderlabs.com',
                external_id: 'user@2',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-23',
    name: 'intercom',
    description:
      'V2 version : external_id set as identifier in rETL flow, email held only by another external_id',
    scenario: 'Business',
    successCriteria:
      'Another user holds the email: response should create a separate contact with both fields',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@1', 'other-owner@rudderlabs.com'),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: v2Headers,
              method: 'POST',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'other-owner@rudderlabs.com',
                external_id: 'user@1',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-24',
    name: 'intercom',
    description:
      'V2 version : external_id set as identifier in rETL flow, contact holds the email without an external_id',
    scenario: 'Business',
    successCriteria:
      'Intercom refuses a create here, so the response should update that contact with the external_id',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@1', 'email-only@rudderlabs.com'),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/8070129940741e45d043`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'email-only@rudderlabs.com',
                external_id: 'user@1',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-25',
    name: 'intercom',
    description:
      'V2 version : external_id set as identifier in rETL flow, search is stale about a claimed contact',
    scenario: 'Business',
    successCriteria:
      'The direct read shows the contact is taken: response should create a separate contact',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: rETLExternalIdMessage('user@1', 'stale-index@rudderlabs.com'),
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: v2Endpoint,
              headers: v2Headers,
              method: 'POST',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'stale-index@rudderlabs.com',
                external_id: 'user@1',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-26',
    name: 'intercom',
    description: 'V2 version : external_id in rETL traits with email but no lookup override',
    scenario: 'Business',
    successCriteria:
      'Without the lookup override, behaviour is unchanged: match by email and drop external_id',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              ...rETLExternalIdMessage('user@2', 'test+2@rudderlabs.com'),
              integrations: { All: true },
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/7070129940741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'test+2@rudderlabs.com',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-28',
    name: 'intercom',
    description:
      'V2 version : external_id selected on the Contact object along with email, without a lookup override',
    scenario: 'Business',
    successCriteria:
      'Contact found by external_id: response should update it with both email and external_id',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              ...rETLExternalIdMessage('user@2', 'test+2@rudderlabs.com'),
              context: {
                externalId: [
                  { id: 'user@2', type: 'INTERCOM-contact', identifierType: 'external_id' },
                ],
                mappedToDestination: 'true',
              },
              integrations: { All: true },
              traits: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'test+2@rudderlabs.com',
                phone: '+91 9999999999',
              },
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/70701240741e45d040`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'test+2@rudderlabs.com',
                external_id: 'user@2',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
  {
    id: 'intercom-identify-test-27',
    name: 'intercom',
    description: 'V2 version : rETL row claims an email-only contact with company.remove set',
    scenario: 'Business',
    successCriteria:
      'The row was not found by external_id, so no company detach runs: the only request is the PUT',
    feature: 'processor',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: [
          {
            destination: v2Destination,
            message: {
              ...rETLExternalIdMessage('user@1', 'email-only@rudderlabs.com'),
              traits: {
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'email-only@rudderlabs.com',
                external_id: 'user@1',
                phone: '+91 9999999999',
                company: { id: 'no-detach-mock-exists', remove: true },
              },
            },
            metadata: generateMetadata(1),
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: transformResultBuilder({
              userId: '',
              endpoint: `${v2Endpoint}/8070129940741e45d043`,
              headers: v2Headers,
              method: 'PUT',
              JSON: {
                company: { id: 'no-detach-mock-exists', remove: true },
                custom_attributes: { key1: 'value1', key2: 'value2' },
                email: 'email-only@rudderlabs.com',
                external_id: 'user@1',
                phone: '+91 9999999999',
              },
            }),
            statusCode: 200,
            metadata: generateMetadata(1),
          },
        ],
      },
    },
  },
];
