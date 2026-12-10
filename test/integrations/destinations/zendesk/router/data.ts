import { authHeader1, authHeader5, secret1, secret2, secret3, secret4 } from '../maskedSecrets';
import type MockAxiosAdapter from 'axios-mock-adapter';

const workspaceId = 'zendesk-router-fixture';
const destinationId = 'xxxxxxxxxxxxxxxxxxxxxxxO51P';
const destinationDefinition = {
  DisplayName: 'Zendesk',
  ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
  Name: 'ZENDESK',
};
const destinationV1 = {
  Config: {
    apiToken: secret1,
    domain: 'rudderlabshelp',
    email: 'myDummyUserName1',
    sourceName: 'abc',
  },
  DestinationDefinition: destinationDefinition,
  Enabled: true,
  ID: destinationId,
  Name: 'zendesk',
  Transformations: [],
  WorkspaceID: workspaceId,
  version: 1,
};
const oauthToken = secret2;
const oauthSubdomain = 'oauthhelp';
const destinationV2 = {
  ...destinationV1,
  version: 2,
  Config: { sourceName: 'abc', rudderAccountId: 'zendesk-oauth-account' },
  deliveryAccount: {
    id: 'zendesk-oauth-account',
    options: { subdomain: oauthSubdomain },
    secret: {},
    accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
  },
};
const destinationV2WithoutSubdomain = {
  ...destinationV2,
  deliveryAccount: { ...destinationV2.deliveryAccount, options: {} },
};
const message = {
  anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
  channel: 'web',
  context: { traits: { email: 'example124@email.com', name: 'abcd124' } },
  event: 'test-track-event124',
  messageId: '1c272800-d4f2-4fe6-af81-6429b7cb029f',
  properties: { test_prop: 'test_prop_value_124' },
  type: 'track',
  userId: 'abcd-124',
};
const metadataV1 = { jobId: 101, userId: 'u1', destinationId, workspaceId, secret: null };
const metadataV2 = { ...metadataV1, jobId: 102, secret: { accessToken: oauthToken } };
const messageV2 = {
  ...message,
  context: { traits: { email: 'oauth-v2@example.com', name: 'abcd124' } },
};
const marketplaceHeaders = {
  1: {
    'X-Zendesk-Marketplace-Name': 'RudderStack',
    'X-Zendesk-Marketplace-Organization-Id': '3339',
    'X-Zendesk-Marketplace-App-Id': '263241',
  },
  2: {
    'X-Zendesk-Marketplace-Name': 'RudderStack',
    'X-Zendesk-Marketplace-Organization-Id': '5495',
    'X-Zendesk-Marketplace-App-Id': '1325066',
  },
};
const expectedBody = (email: string) => ({
  event: {
    description: 'test-track-event124',
    type: 'test-track-event124',
    source: 'abc',
    properties: { test_prop: 'test_prop_value_124' },
  },
  profile: {
    type: 'test-track-event124',
    source: 'abc',
    identifiers: [{ type: 'email', value: email }],
  },
});
const expectedRequest = ({
  authorization,
  email,
  subdomain = 'rudderlabshelp',
  integrationVersion = 1,
}: {
  authorization: string;
  email: string;
  subdomain?: string;
  integrationVersion?: 1 | 2;
}) => ({
  version: '1',
  type: 'REST',
  method: 'POST',
  endpoint: `https://${subdomain}.zendesk.com/api/v2/users/900113780483/events`,
  endpointPath: '/users/:id/events',
  headers: {
    Authorization: authorization,
    'Content-Type': 'application/json',
    ...marketplaceHeaders[integrationVersion],
  },
  params: {},
  body: { JSON: expectedBody(email), XML: {}, JSON_ARRAY: {}, FORM: {} },
  files: {},
});

const routerCase = ({
  id,
  description,
  mockFns,
  inputs,
  output,
  comment,
}: {
  id: string;
  description: string;
  mockFns?: (mock: MockAxiosAdapter) => void;
  inputs: any[];
  output: any[];
  comment?: string;
}) => ({
  id,
  name: 'zendesk',
  description,
  comment,
  scenario: description,
  successCriteria: description,
  feature: 'router',
  module: 'destination',
  version: 'v0',
  mockFns,
  input: { request: { method: 'POST', body: { destType: 'zendesk', input: inputs } } },
  output: { response: { status: 200, body: { output } } },
});

const response = (destination: any, metadata: any, batchedRequest?: any) => ({
  ...(batchedRequest ? { batchedRequest } : {}),
  metadata: [metadata],
  destination,
  batched: !!batchedRequest,
  statusCode: batchedRequest ? 200 : 299,
});
const mockUserLookup =
  (email: string, subdomain = 'rudderlabshelp') =>
  (mock: MockAxiosAdapter) => {
    mock
      .onGet(
        `https://${subdomain}.zendesk.com/api/v2/users/search.json?query=${encodeURIComponent(email)}`,
      )
      .reply(200, {
        count: 1,
        next_page: null,
        previous_page: null,
        users: [{ id: 900113780483 }],
      });
  };
const mockFields = (type: 'user_fields' | 'organization_fields') => (mock: MockAxiosAdapter) => {
  mock
    .onGet(`https://rudderlabshelp.zendesk.com/api/v2/${type}.json`)
    .reply(200, { [type]: [], next_page: null });
};
const mockIdentify = (mock: MockAxiosAdapter) => {
  mockFields('user_fields')(mock);
  mock
    .onPost('https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json')
    .reply(200, { user: { id: 900113780483 } });
};
const mockGroup = (mock: MockAxiosAdapter) => {
  mockFields('organization_fields')(mock);
  mock
    .onPost('https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json')
    .reply(200, { organization: { id: 98 } });
  mockUserLookup('example124@email.com')(mock);
  mock
    .onGet(
      'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    )
    .reply(200, { organization_memberships: [] });
};

// Cases that register their own Zendesk HTTP mocks.
const casesWithOwnMocks = [
  routerCase({
    id: 'zendesk-router-identify',
    description: 'Identify completes its writes and emits a request-free 299',
    mockFns: mockIdentify,
    inputs: [
      {
        message: {
          type: 'identify',
          userId: 'abcd-124',
          traits: { name: 'N', email: 'n@example.com' },
        },
        metadata: metadataV1,
        destination: destinationV1,
      },
    ],
    output: [response(destinationV1, metadataV1)],
  }),
  routerCase({
    id: 'zendesk-router-group',
    description: 'Group upserts an organization and delivers a membership',
    mockFns: mockGroup,
    inputs: [
      {
        message: {
          type: 'group',
          userId: 'abcd-124',
          groupId: 'group-124',
          traits: { name: 'Org' },
          context: { traits: { email: 'example124@email.com' } },
        },
        metadata: metadataV1,
        destination: destinationV1,
      },
    ],
    output: [
      response(destinationV1, metadataV1, {
        ...expectedRequest({ authorization: authHeader1, email: 'example124@email.com' }),
        endpoint: 'https://rudderlabshelp.zendesk.com/api/v2/organization_memberships.json',
        endpointPath: '/organization_memberships.json',
        body: {
          JSON: { organization_membership: { user_id: 900113780483, organization_id: 98 } },
          XML: {},
          JSON_ARRAY: {},
          FORM: {},
        },
      }),
    ],
  }),
  routerCase({
    id: 'zendesk-router-v1-track',
    description: 'v1 track uses Basic auth with the customer API token',
    mockFns: mockUserLookup('example124@email.com'),
    inputs: [{ message, metadata: metadataV1, destination: destinationV1 }],
    output: [
      response(
        destinationV1,
        metadataV1,
        expectedRequest({ authorization: authHeader1, email: 'example124@email.com' }),
      ),
    ],
  }),
  routerCase({
    id: 'zendesk-router-v2-oauth-track',
    description: 'v2 track uses OAuth credentials instead of the v1 API token',
    mockFns: mockUserLookup('oauth-v2@example.com', oauthSubdomain),
    inputs: [{ message: messageV2, metadata: metadataV2, destination: destinationV2 }],
    output: [
      response(
        destinationV2,
        metadataV2,
        expectedRequest({
          authorization: `Bearer ${oauthToken}`,
          email: 'oauth-v2@example.com',
          subdomain: oauthSubdomain,
          integrationVersion: 2,
        }),
      ),
    ],
  }),
  routerCase({
    id: 'zendesk-router-mixed-v1-v2-track',
    description: 'A mixed batch keeps each Zendesk job’s version-specific headers',
    mockFns: (mock) => {
      mockUserLookup('example124@email.com')(mock);
      mockUserLookup('oauth-v2@example.com', oauthSubdomain)(mock);
    },
    inputs: [
      { message, metadata: metadataV1, destination: destinationV1 },
      { message: messageV2, metadata: metadataV2, destination: destinationV2 },
    ],
    output: [
      response(
        destinationV1,
        metadataV1,
        expectedRequest({ authorization: authHeader1, email: 'example124@email.com' }),
      ),
      response(
        destinationV2,
        metadataV2,
        expectedRequest({
          authorization: `Bearer ${oauthToken}`,
          email: 'oauth-v2@example.com',
          subdomain: oauthSubdomain,
          integrationVersion: 2,
        }),
      ),
    ],
  }),
  routerCase({
    id: 'zendesk-router-v2-missing-subdomain',
    description: 'v2 rejects an OAuth account without a subdomain',
    inputs: [
      { message: messageV2, metadata: metadataV2, destination: destinationV2WithoutSubdomain },
    ],
    output: [
      {
        metadata: [metadataV2],
        destination: destinationV2WithoutSubdomain,
        batched: false,
        statusCode: 400,
        error:
          'destination.deliveryAccount.options.subdomain: Zendesk v2 requires a valid OAuth account subdomain',
        statTags: {
          destType: 'ZENDESK',
          destinationId,
          workspaceId,
          errorCategory: 'dataValidation',
          errorType: 'configuration',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
        },
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-v1-null-optional-identify',
    description: 'v1 identify accepts null secret, event, context, and source name',
    mockFns: mockIdentify,
    inputs: [
      {
        message: {
          type: 'identify',
          userId: 'abcd-124',
          traits: { name: 'N', email: 'n@example.com' },
          event: null,
          context: null,
        },
        metadata: metadataV1,
        destination: { ...destinationV1, Config: { ...destinationV1.Config, sourceName: null } },
      },
    ],
    output: [
      response(
        { ...destinationV1, Config: { ...destinationV1.Config, sourceName: null } },
        metadataV1,
      ),
    ],
  }),
  routerCase({
    id: 'zendesk-router-v1-null-optional-group',
    description: 'v1 org-only group accepts null secret, event, context, and source name',
    mockFns: mockFields('organization_fields'),
    inputs: [
      {
        message: {
          type: 'group',
          userId: null,
          groupId: 'group-124',
          traits: { name: 'Org' },
          event: null,
          context: null,
        },
        metadata: metadataV1,
        destination: {
          ...destinationV1,
          Config: { ...destinationV1.Config, sourceName: null, sendGroupCallsWithoutUserId: true },
        },
      },
    ],
    output: [
      response(
        {
          ...destinationV1,
          Config: { ...destinationV1.Config, sourceName: null, sendGroupCallsWithoutUserId: true },
        },
        metadataV1,
        {
          ...expectedRequest({ authorization: authHeader1, email: 'example124@email.com' }),
          endpoint: 'https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
          endpointPath: '/organizations/create_or_update.json',
          body: {
            JSON: {
              organization: {
                name: 'Org',
                external_id: 'group-124',
                organization_fields: { id: 'group-124' },
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
        },
      ),
    ],
  }),
];

// Cases served by the shared Zendesk HTTP mocks in network.ts.
const casesWithSharedMocks = [
  routerCase({
    id: 'zendesk-router-identify-missing-name',
    description: 'Identify without a name trait is rejected',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {},
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          originalTimestamp: '2020-03-23T18:27:28.98Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51573',
          sentAt: '2020-03-23T18:27:28.981Z',
          timestamp: '2020-03-23T23:57:29.021+05:30',
          type: 'identify',
          userId: 'abcd-124',
        },
        metadata: {
          jobId: 10000,
          workspaceId,
        },
      },
    ],
    output: [
      {
        error: 'Missing required value from "name"',
        statTags: {
          destType: 'ZENDESK',
          errorCategory: 'dataValidation',
          errorType: 'instrumentation',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
          workspaceId,
        },
        statusCode: 400,
        metadata: [
          {
            jobId: 10000,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-track-missing-email',
    description: 'Track without an email trait is rejected',
    inputs: [
      {
        message: {
          anonymousId: '223b5f40-9543-4456-a7aa-945c43048185',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.15',
            },
            campaign: {},
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.15',
            },
            locale: 'en-US',
            os: {
              name: '',
              version: '',
            },
            page: {
              path: '/home/a/Desktop/pybox/Bingads.html',
              referrer: '$direct',
              referring_domain: '',
              search: '',
              title: 'Rudder Test',
              url: 'file:///home/a/Desktop/pybox/Bingads.html',
            },
            screen: {
              density: 1,
            },
            traits: {
              country: 'UK',
              name: 'John Wick',
              userId: 'abcd-124',
            },
            userAgent:
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/89.0.4389.90 Safari/537.36',
          },
          event: 'Rudderlabs Track me',
          integrations: {
            All: true,
          },
          messageId: '017f5227-ead3-4b7d-9794-1465022327be',
          originalTimestamp: '2021-03-25T14:36:47.695Z',
          properties: {
            category: 'category',
            label: 'label',
            userId: 'abcd-124',
            value: 'value',
          },
          receivedAt: '2021-03-25T20:06:47.701+05:30',
          request_ip: '[::1]',
          rudderId: 'd1b1b23f-c855-4b86-bad7-091f7bbe99fe',
          sentAt: '2021-03-25T14:36:47.695Z',
          timestamp: '2021-03-25T20:06:47.701+05:30',
          type: 'track',
          userId: '0000000000',
        },
        metadata: {
          sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
          destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          jobId: 47,
          destinationType: 'ZENDESK',
          messageId: '017f5227-ead3-4b7d-9794-1465022327be',
          messageIds: null,
          rudderId: 'd1b1b23f-c855-4b86-bad7-091f7bbe99fe',
          receivedAt: '2021-03-25T20:06:47.701+05:30',
          workspaceId,
        },
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret3,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        libraries: [],
        request: {
          query: {},
        },
      },
    ],
    output: [
      {
        error: 'email not found in traits.',
        statTags: {
          destType: 'ZENDESK',
          errorCategory: 'dataValidation',
          errorType: 'instrumentation',
          destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
          workspaceId,
        },
        statusCode: 400,
        metadata: [
          {
            sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
            destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
            jobId: 47,
            destinationType: 'ZENDESK',
            messageId: '017f5227-ead3-4b7d-9794-1465022327be',
            messageIds: null,
            rudderId: 'd1b1b23f-c855-4b86-bad7-091f7bbe99fe',
            receivedAt: '2021-03-25T20:06:47.701+05:30',
            workspaceId,
          },
        ],
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret3,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        batched: false,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-context-traits',
    description: 'Identify with context traits upserts the user and returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example124@email.com',
              name: 'abcd124',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          originalTimestamp: '2020-03-23T18:27:28.98Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51573',
          sentAt: '2020-03-23T18:27:28.981Z',
          timestamp: '2020-03-23T23:57:29.021+05:30',
          type: 'identify',
          userId: 'abcd-124',
        },
        metadata: {
          jobId: 10002,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10002,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-context-company',
    description: 'Identify with a company in context traits upserts the user and returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          type: 'identify',
          sentAt: '2020-03-17T12:16:56.003Z',
          userId: 'abcd-124',
          channel: 'web',
          context: {
            ip: '0.0.0.0',
            os: {
              name: '',
              version: '',
            },
            app: {
              name: 'RudderLabs JavaScript SDK',
              build: '1.0.0',
              version: '1.1.0-beta.2',
              namespace: 'com.rudderlabs.javascript',
            },
            locale: 'en-GB',
            screen: {
              density: 2,
            },
            traits: {
              name: 'abcd124',
              email: 'example124@email.com',
              company: {
                id: 900001329943,
                name: 'test',
                remove: true,
              },
            },
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.132 Safari/537.36',
          },
          messageId: 'd26b4de7-8bb5-4554-91aa-c80b8b2182e0',
          anonymousId: 'ba1bb99c-a979-45dc-93f0-7b0f2343ad4a',
          integrations: {
            All: true,
          },
          originalTimestamp: '2020-03-17T12:16:56.002Z',
        },
        metadata: {
          jobId: 10005,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10005,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-traits-company',
    description: 'Identify with a company in top-level traits upserts the user and returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          type: 'identify',
          sentAt: '2020-03-17T12:16:56.003Z',
          userId: 'abcd-124',
          channel: 'web',
          context: {
            ip: '0.0.0.0',
            os: {
              name: '',
              version: '',
            },
            app: {
              name: 'RudderLabs JavaScript SDK',
              build: '1.0.0',
              version: '1.1.0-beta.2',
              namespace: 'com.rudderlabs.javascript',
            },
            locale: 'en-GB',
            screen: {
              density: 2,
            },
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.132 Safari/537.36',
          },
          traits: {
            name: 'abcd124',
            email: 'example124@email.com',
            company: {
              id: 900001329943,
              name: 'test',
              remove: true,
            },
          },
          messageId: 'd26b4de7-8bb5-4554-91aa-c80b8b2182e0',
          anonymousId: 'ba1bb99c-a979-45dc-93f0-7b0f2343ad4a',
          integrations: {
            All: true,
          },
          originalTimestamp: '2020-03-17T12:16:56.002Z',
        },
        metadata: {
          jobId: 10006,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10006,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-custom-trait',
    description: 'Identify with a custom trait upserts the user and returns 299',
    inputs: [
      {
        message: {
          anonymousId: '223b5f40-9543-4456-a7aa-945c43048185',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.15',
            },
            campaign: {},
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.15',
            },
            locale: 'en-US',
            os: {
              name: '',
              version: '',
            },
            page: {
              path: '/home/a/Desktop/pybox/Bingads.html',
              referrer: '$direct',
              referring_domain: '',
              search: '',
              title: 'Rudder Test',
              url: 'file:///home/a/Desktop/pybox/Bingads.html',
            },
            screen: {
              density: 1,
            },
            traits: {
              country: 'UK',
              email: 'johnwick@example.com',
              name: 'John Wick',
              userId: 'abcd-124',
            },
            userAgent:
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/89.0.4389.90 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '32ccd509-25c3-4d12-9d0d-14ff73580e6c',
          originalTimestamp: '2021-03-25T10:08:21.734Z',
          receivedAt: '2021-03-25T15:38:21.751+05:30',
          request_ip: '[::1]',
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          sentAt: '2021-03-25T10:08:21.734Z',
          timestamp: '2021-03-25T15:38:21.751+05:30',
          type: 'identify',
          userId: '12345678',
        },
        metadata: {
          sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
          destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          jobId: 23,
          destinationType: 'ZENDESK',
          messageId: '32ccd509-25c3-4d12-9d0d-14ff73580e6c',
          messageIds: null,
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          receivedAt: '2021-03-25T15:38:21.751+05:30',
          workspaceId,
        },
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: false,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        libraries: [],
        request: {
          query: {},
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
            destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
            jobId: 23,
            destinationType: 'ZENDESK',
            messageId: '32ccd509-25c3-4d12-9d0d-14ff73580e6c',
            messageIds: null,
            rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
            receivedAt: '2021-03-25T15:38:21.751+05:30',
            workspaceId,
          },
        ],
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: false,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-company-default-config',
    description: 'Identify with company and custom traits on default config returns 299',
    inputs: [
      {
        message: {
          anonymousId: '223b5f40-9543-4456-a7aa-945c43048185',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.15',
            },
            campaign: {},
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.15',
            },
            locale: 'en-US',
            os: {
              name: '',
              version: '',
            },
            page: {
              path: '/home/a/Desktop/pybox/Bingads.html',
              referrer: '$direct',
              referring_domain: '',
              search: '',
              title: 'Rudder Test',
              url: 'file:///home/a/Desktop/pybox/Bingads.html',
            },
            screen: {
              density: 1,
            },
            traits: {
              company: {
                id: 900001329943,
                remove: true,
              },
              country: 'UK',
              email: 'johnwick@example.com',
              name: 'John Wick',
              userId: 'abcd-124',
            },
            userAgent:
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/89.0.4389.90 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '4070994c-1a63-493d-9dc4-889d45c01b1c',
          originalTimestamp: '2021-03-25T10:27:05.355Z',
          receivedAt: '2021-03-25T15:57:05.369+05:30',
          request_ip: '[::1]',
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          sentAt: '2021-03-25T10:27:05.355Z',
          timestamp: '2021-03-25T15:57:05.369+05:30',
          type: 'identify',
          userId: '12345678',
        },
        metadata: {
          sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
          destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          jobId: 31,
          destinationType: 'ZENDESK',
          messageId: '4070994c-1a63-493d-9dc4-889d45c01b1c',
          messageIds: null,
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          receivedAt: '2021-03-25T15:57:05.369+05:30',
          workspaceId,
        },
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: false,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        libraries: [],
        request: {
          query: {},
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
            destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
            jobId: 31,
            destinationType: 'ZENDESK',
            messageId: '4070994c-1a63-493d-9dc4-889d45c01b1c',
            messageIds: null,
            rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
            receivedAt: '2021-03-25T15:57:05.369+05:30',
            workspaceId,
          },
        ],
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: false,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: false,
            sendGroupCallsWithoutUserId: false,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-company-org-removal',
    description: 'Identify with company and custom traits and organization removal returns 299',
    inputs: [
      {
        message: {
          anonymousId: '223b5f40-9543-4456-a7aa-945c43048185',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.15',
            },
            campaign: {},
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.15',
            },
            locale: 'en-US',
            os: {
              name: '',
              version: '',
            },
            page: {
              path: '/home/a/Desktop/pybox/Bingads.html',
              referrer: '$direct',
              referring_domain: '',
              search: '',
              title: 'Rudder Test',
              url: 'file:///home/a/Desktop/pybox/Bingads.html',
            },
            screen: {
              density: 1,
            },
            traits: {
              company: {
                id: 900001329943,
                remove: true,
              },
              country: 'UK',
              email: 'johnwick@example.com',
              name: 'John Wick',
              userId: 'abcd-124',
            },
            userAgent:
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/89.0.4389.90 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: 'dd72a843-f865-4f7e-80eb-1f859e84e48c',
          originalTimestamp: '2021-03-25T12:48:42.188Z',
          receivedAt: '2021-03-25T18:18:42.193+05:30',
          request_ip: '[::1]',
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          sentAt: '2021-03-25T12:48:42.188Z',
          timestamp: '2021-03-25T18:18:42.193+05:30',
          type: 'identify',
          userId: '12345678',
        },
        metadata: {
          sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
          destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          jobId: 38,
          destinationType: 'ZENDESK',
          messageId: 'dd72a843-f865-4f7e-80eb-1f859e84e48c',
          messageIds: null,
          rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
          receivedAt: '2021-03-25T18:18:42.193+05:30',
          workspaceId,
        },
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        libraries: [],
        request: {
          query: {},
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            sourceId: '1pvRRLH8kBCH6c88kNAQjRmhb8Z',
            destinationId: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
            jobId: 38,
            destinationType: 'ZENDESK',
            messageId: 'dd72a843-f865-4f7e-80eb-1f859e84e48c',
            messageIds: null,
            rudderId: '32cea78b-a0d6-41de-9d23-201c49bd80b7',
            receivedAt: '2021-03-25T18:18:42.193+05:30',
            workspaceId,
          },
        ],
        destination: {
          ID: 'xxxXXXXXXXXXXXxxxxxxxxxorpz',
          Name: 'Zendesk',
          DestinationDefinition: {
            ID: '1pvRK5OiIrZkhCbFISQY5e55hX1',
            Name: 'ZENDESK',
            DisplayName: 'Zendesk',
            Config: {
              destConfig: {
                defaultConfig: [
                  'email',
                  'apiToken',
                  'domain',
                  'createUsersAsVerified',
                  'sendGroupCallsWithoutUserId',
                  'removeUsersFromOrganization',
                ],
              },
              excludeKeys: [],
              includeKeys: [],
              routerTransform: false,
              secretKeys: ['apiToken'],
              supportedSourceTypes: [
                'android',
                'ios',
                'web',
                'unity',
                'amp',
                'cloud',
                'reactnative',
              ],
            },
          },
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'test@rudder.com',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          Enabled: true,
          Transformations: [],
          IsProcessorEnabled: true,
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-group-missing-user-id',
    description: 'Group without a userId is rejected when sendGroupCallsWithoutUserId is off',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: false,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example1245@email.com',
              name: 'abcd1245',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          groupId: 'group-124',
          integrations: {
            All: true,
          },
          messageId: '2d54ba80-ce5f-4bcb-b1d7-7587e7a865fc',
          originalTimestamp: '2020-03-23T18:27:28.983Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51574',
          sentAt: '2020-03-23T18:27:28.983Z',
          timestamp: '2020-03-23T23:57:29.022+05:30',
          traits: {
            domainNames: 'cw124.com',
            email: 'group_email_124@xyz.com',
            name: 'group-124',
          },
          type: 'group',
        },
        metadata: {
          jobId: 10012,
          workspaceId,
        },
      },
    ],
    output: [
      {
        error: 'UserId is a mandatory field for group',
        statTags: {
          destType: 'ZENDESK',
          errorCategory: 'dataValidation',
          errorType: 'instrumentation',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
          workspaceId,
        },
        statusCode: 400,
        metadata: [
          {
            jobId: 10012,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: false,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-page-unsupported',
    description: 'Page events are rejected as unsupported',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example1245@email.com',
              name: 'abcd1245',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          groupId: 'group-124',
          integrations: {
            All: true,
          },
          messageId: '2d54ba80-ce5f-4bcb-b1d7-7587e7a865fc',
          originalTimestamp: '2020-03-23T18:27:28.983Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51574',
          sentAt: '2020-03-23T18:27:28.983Z',
          timestamp: '2020-03-23T23:57:29.022+05:30',
          traits: {
            domainNames: 'cw124.com',
            email: 'group_email_124@xyz.com',
            name: 'group-124',
          },
          type: 'page',
        },
        metadata: {
          jobId: 10013,
          workspaceId,
        },
      },
    ],
    output: [
      {
        error: 'Event type page is not supported',
        statTags: {
          destType: 'ZENDESK',
          errorCategory: 'dataValidation',
          errorType: 'instrumentation',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
          workspaceId,
        },
        statusCode: 400,
        metadata: [
          {
            jobId: 10013,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-group-without-user-id',
    description:
      'Group without a userId upserts the organization when sendGroupCallsWithoutUserId is on',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example1245@email.com',
              name: 'abcd1245',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          groupId: 'group-124',
          integrations: {
            All: true,
          },
          messageId: '2d54ba80-ce5f-4bcb-b1d7-7587e7a865fc',
          originalTimestamp: '2020-03-23T18:27:28.983Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51574',
          sentAt: '2020-03-23T18:27:28.983Z',
          timestamp: '2020-03-23T23:57:29.022+05:30',
          traits: {
            domainNames: 'cw124.com',
            email: 'group_email_124@xyz.com',
            name: 'group-124',
          },
          type: 'group',
        },
        metadata: {
          jobId: 10014,
          workspaceId,
        },
      },
    ],
    output: [
      {
        batchedRequest: {
          version: '1',
          type: 'REST',
          method: 'POST',
          endpoint: 'https://blendohelp.zendesk.com/api/v2/organizations/create_or_update.json',
          headers: {
            Authorization: authHeader5,
            'Content-Type': 'application/json',
            'X-Zendesk-Marketplace-Name': 'RudderStack',
            'X-Zendesk-Marketplace-Organization-Id': '3339',
            'X-Zendesk-Marketplace-App-Id': '263241',
          },
          params: {},
          body: {
            JSON: {
              organization: {
                name: 'group-124',
                domain_names: 'cw124.com',
                external_id: 'group-124',
                organization_fields: {
                  id: 'group-124',
                  email: 'group_email_124@xyz.com',
                },
              },
            },
            JSON_ARRAY: {},
            XML: {},
            FORM: {},
          },
          files: {},
          endpointPath: '/organizations/create_or_update.json',
        },
        metadata: [
          {
            jobId: 10014,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret4,
            createUsersAsVerified: true,
            domain: 'blendohelp',
            email: 'myDummyUserName2',
            password: 'myDummyPwd2',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: true,
        statusCode: 200,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-company-no-email',
    description: 'Identify with a company and no email upserts the user and returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          type: 'identify',
          sentAt: '2020-03-17T12:16:56.003Z',
          userId: 'abcd-124',
          channel: 'web',
          context: {
            ip: '0.0.0.0',
            os: {
              name: '',
              version: '',
            },
            app: {
              name: 'RudderLabs JavaScript SDK',
              build: '1.0.0',
              version: '1.1.0-beta.2',
              namespace: 'com.rudderlabs.javascript',
            },
            locale: 'en-GB',
            screen: {
              density: 2,
            },
            traits: {
              name: 'abcd124',
              company: {
                id: 900001329943,
                name: 'test',
                remove: true,
              },
            },
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.132 Safari/537.36',
          },
          messageId: 'd26b4de7-8bb5-4554-91aa-c80b8b2182e0',
          anonymousId: 'ba1bb99c-a979-45dc-93f0-7b0f2343ad4a',
          integrations: {
            All: true,
          },
          originalTimestamp: '2020-03-17T12:16:56.002Z',
        },
        metadata: {
          jobId: 10015,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10015,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-search-by-external-id',
    description: 'Identify with searchByExternalId upserts the user and returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          request_ip: '[::1]:51573',
          type: 'identify',
          userId: 'abcd-144',
          traits: {
            email: 'example124@email.com',
            name: 'name_abcd144',
          },
        },
        metadata: {
          jobId: 10016,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10016,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-group-missing-traits',
    description: 'Group without organization traits is rejected',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example124@email.com',
              name: 'abcd124',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          groupId: 'group-124',
          integrations: {
            All: true,
          },
          messageId: '2d54ba80-ce5f-4bcb-b1d7-7587e7a865fc',
          originalTimestamp: '2020-03-23T18:27:28.983Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51574',
          sentAt: '2020-03-23T18:27:28.983Z',
          timestamp: '2020-03-23T23:57:29.022+05:30',
          type: 'group',
          userId: 'abcd-124',
        },
        metadata: {
          jobId: 10019,
          workspaceId,
        },
      },
    ],
    output: [
      {
        error: 'Organisation Traits are missing. Aborting.',
        statTags: {
          destType: 'ZENDESK',
          errorCategory: 'dataValidation',
          errorType: 'instrumentation',
          feature: 'router',
          implementation: 'native',
          module: 'destination',
          workspaceId,
        },
        statusCode: 400,
        metadata: [
          {
            jobId: 10019,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-primary-email-other-identities',
    description:
      'searchByExternalId: user whose primary identities are phone and email gets the new primary email',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          request_ip: '[::1]:51573',
          type: 'identify',
          userId: 'test-user-id',
          traits: {
            email: 'example@email.com',
            name: 'test-user-name',
          },
        },
        metadata: {
          jobId: 10020,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10020,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-no-primary-email',
    description: 'searchByExternalId: user with no primary email gets the new email',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          request_ip: '[::1]:51573',
          type: 'identify',
          userId: 'test-user-id-no-primary-email',
          traits: {
            email: 'example@email.com',
            name: 'test-user-name',
          },
        },
        metadata: {
          jobId: 10021,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10021,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-same-primary-email',
    description: 'searchByExternalId: user whose primary email already matches is left unchanged',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          request_ip: '[::1]:51573',
          type: 'identify',
          userId: 'test-user-id-with-same-primary-email',
          traits: {
            email: 'example@email.com',
            name: 'test-user-name',
          },
        },
        metadata: {
          jobId: 10022,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10022,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-secondary-email-to-primary',
    description: 'searchByExternalId: an existing secondary email is made primary',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        message: {
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          request_ip: '[::1]:51573',
          type: 'identify',
          userId: 'test-user-id-with-secondary-email',
          traits: {
            email: 'example115@email.com',
            name: 'test-user-name',
          },
        },
        metadata: {
          jobId: 10023,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10023,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
            searchByExternalId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-fields-as-string',
    description: 'Identify when Zendesk returns fields as a string instead of an array returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            domain: 'rudderlabshelp1',
            email: 'myDummyUserName1',
          },
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          context: {
            traits: {
              name: 'abcd124',
            },
          },
          type: 'identify',
          userId: 'abcd-124',
        },
        metadata: {
          jobId: 10024,
          workspaceId,
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 10024,
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            domain: 'rudderlabshelp1',
            email: 'myDummyUserName1',
          },
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
  routerCase({
    id: 'zendesk-router-identify-router-context-traits',
    description: 'Identify with context traits and organization settings returns 299',
    inputs: [
      {
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        metadata: {
          jobId: 2,
          userId: 'u1',
          workspaceId,
        },
        message: {
          anonymousId: '297b0750-934b-4411-b66c-9b418cdbc0c9',
          channel: 'web',
          context: {
            app: {
              build: '1.0.0',
              name: 'RudderLabs JavaScript SDK',
              namespace: 'com.rudderlabs.javascript',
              version: '1.1.0-beta.2',
            },
            ip: '0.0.0.0',
            library: {
              name: 'RudderLabs JavaScript SDK',
              version: '1.1.0-beta.2',
            },
            locale: 'en-GB',
            os: {
              name: '',
              version: '',
            },
            screen: {
              density: 2,
            },
            traits: {
              email: 'example124@email.com',
              name: 'abcd124',
            },
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.149 Safari/537.36',
          },
          integrations: {
            All: true,
          },
          messageId: '0bab70e8-bf2f-449a-a19b-ca6e3bfed9b7',
          originalTimestamp: '2020-03-23T18:27:28.98Z',
          receivedAt: '2020-03-23T23:57:29.022+05:30',
          request_ip: '[::1]:51573',
          sentAt: '2020-03-23T18:27:28.981Z',
          timestamp: '2020-03-23T23:57:29.021+05:30',
          type: 'identify',
          userId: 'abcd-124',
        },
      },
    ],
    output: [
      {
        metadata: [
          {
            jobId: 2,
            userId: 'u1',
            workspaceId,
          },
        ],
        destination: {
          Config: {
            apiToken: secret1,
            createUsersAsVerified: true,
            domain: 'rudderlabshelp',
            email: 'myDummyUserName1',
            password: 'myDummyPwd1',
            removeUsersFromOrganization: true,
            sendGroupCallsWithoutUserId: true,
          },
          DestinationDefinition: {
            DisplayName: 'Zendesk',
            ID: '1YknZ1ENqB8UurJQJE2VrEA61tr',
            Name: 'ZENDESK',
          },
          Enabled: true,
          ID: 'xxxxxxxxxxxxxxxxxxxxxxxO51P',
          Name: 'zendesk',
          Transformations: [],
        },
        batched: false,
        statusCode: 299,
      },
    ],
  }),
];

export const data = [...casesWithOwnMocks, ...casesWithSharedMocks];
