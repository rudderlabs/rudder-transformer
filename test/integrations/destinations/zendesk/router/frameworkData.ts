import type MockAxiosAdapter from 'axios-mock-adapter';
import type { MockHttpCallsData } from '../../../testTypes';
import { authHeader1, secret1, secret2 } from '../maskedSecrets';

export const workspaceId = 'zendesk-framework-fixture';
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
  'X-Zendesk-Marketplace-Name': 'RudderStack',
  'X-Zendesk-Marketplace-Organization-Id': '3339',
  'X-Zendesk-Marketplace-App-Id': '263241',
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
}: {
  authorization: string;
  email: string;
  subdomain?: string;
}) => ({
  version: '1',
  type: 'REST',
  method: 'POST',
  endpoint: `https://${subdomain}.zendesk.com/api/v2/users/900113780483/events`,
  endpointPath: '/users/:id/events',
  headers: {
    Authorization: authorization,
    'Content-Type': 'application/json',
    ...(!authorization.startsWith('Bearer ') ? marketplaceHeaders : {}),
  },
  params: {},
  body: { JSON: expectedBody(email), XML: {}, JSON_ARRAY: {}, FORM: {} },
  files: {},
});

export const frameworkCase = ({
  id,
  description,
  mockFns,
  assertMockCalls,
  teardownFns,
  inputs,
  output,
  comment,
}: {
  id: string;
  description: string;
  mockFns?: (mock: MockAxiosAdapter) => void;
  assertMockCalls?: (adapters: MockAxiosAdapter[]) => void;
  teardownFns?: (adapters: MockAxiosAdapter[], baselineMocks: MockHttpCallsData[]) => void;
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
  envOverrides: { ZENDESK_BATCHING_FRAMEWORK_ENABLED_WORKSPACE_IDS: workspaceId },
  mockFns,
  assertMockCalls,
  teardownFns,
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

export const frameworkData = [
  frameworkCase({
    id: 'zendesk-framework-identify',
    description: 'Enrolled identify completes its writes and emits a request-free 299',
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
  frameworkCase({
    id: 'zendesk-framework-group',
    description: 'Enrolled group upserts an organization and delivers a membership',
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
  frameworkCase({
    id: 'zendesk-framework-v1-track',
    description: 'Enrolled v1 track uses the framework with legacy Basic auth',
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
  frameworkCase({
    id: 'zendesk-framework-v2-oauth-track',
    description: 'Enrolled v2 track uses OAuth credentials instead of the v1 API token',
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
        }),
      ),
    ],
  }),
  frameworkCase({
    id: 'zendesk-framework-mixed-v1-v2-track',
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
        }),
      ),
    ],
  }),
  frameworkCase({
    id: 'zendesk-framework-v2-missing-subdomain',
    description: 'Enrolled v2 rejects an OAuth account without a subdomain',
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
  frameworkCase({
    id: 'zendesk-framework-v1-null-optional-identify',
    description: 'Enrolled v1 identify accepts null secret, event, context, and source name',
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
  frameworkCase({
    id: 'zendesk-framework-v1-null-optional-group',
    description: 'Enrolled v1 org-only group accepts null secret, event, context, and source name',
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
