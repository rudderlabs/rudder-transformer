import { data as processorCases } from '../processor/data';
import { data as routerCases } from '../router/data';
import { frameworkCase, frameworkData, workspaceId } from '../router/frameworkData';
import { networkCallsData } from '../network';
import type MockAxiosAdapter from 'axios-mock-adapter';
import { registerAxiosMocks } from '../../../testUtils';
import { fieldKeysCache } from '../../../../../src/v0/destinations/zendesk/lookup';
import { expectedCalls } from './expectedCalls';

const callsMade = (adapters: MockAxiosAdapter[]) =>
  adapters.flatMap((adapter) => Object.values(adapter.history).flatMap((history) => history));
const callPaths = (adapters: MockAxiosAdapter[]) =>
  callsMade(adapters).map((call) => `${call.method?.toUpperCase()} ${call.url}`);

const rejectUnmatched = (mock: MockAxiosAdapter, unmatched: string[]) => {
  mock.onAny().reply((request) => {
    unmatched.push(`${request.method?.toUpperCase()} ${request.url}`);
    return [404, { error: 'Unmatched Zendesk request' }];
  });
};

const clearFieldKeys = (input: any) => {
  for (const type of ['user_fields', 'organization_fields']) {
    fieldKeysCache.del(
      JSON.stringify([input.destination.ID, input.destination.Config.domain, null, type]),
    );
  }
};

const searchCalls = networkCallsData.filter(
  (call) => call.httpReq.method === 'GET' && call.httpReq.url.includes('/users/search.json?query='),
);
const identityUpdate = networkCallsData.find(
  (call) => call.httpReq.method === 'PUT' && call.httpReq.url.includes('/identities/'),
);

const overrideGet = (
  mock: MockAxiosAdapter,
  url: string,
  response: { status?: number; data?: unknown; error?: string },
) => {
  const handlers = (
    mock as unknown as { handlers: { get: Parameters<MockAxiosAdapter['onGet']>[] } }
  ).handlers.get.filter((handler) => handler[0] === url);
  if (handlers.length === 0) handlers.push([url]);
  handlers.forEach((handler) => {
    const request = mock.onGet(handler[0], handler[1], handler[2]);
    if (response.error && !response.status) request.networkError();
    else request.reply(response.status || 200, response.data);
  });
};

// Replay every legacy fixture through the workspace-gated router path. The source fixtures
// stay untouched, and expected delivery bodies are projected from their legacy outputs.
const projectRequest = (legacy: any) => {
  const { userId, ...request } = structuredClone(legacy);
  const endpointPath = `/${new URL(request.endpoint).pathname.split('/api/v2/')[1]}`.replace(
    /\d+/g,
    ':id',
  );
  return { ...request, endpointPath };
};

const projectError = (legacy: any, input: any) => ({
  error: legacy.error,
  statTags: {
    ...legacy.statTags,
    feature: 'router',
    ...(input.metadata.destinationId ? { destinationId: input.metadata.destinationId } : {}),
    workspaceId,
  },
  statusCode: legacy.statusCode,
  metadata: [input.metadata],
  destination: input.destination,
  batched: false,
});

const deviations = {
  'already-member': 'An existing membership is acknowledged with a request-free 299.',
  'processor-3':
    'A response-free membership lookup is retryable instead of delivering a membership.',
  'router-1': 'A response-free membership lookup is retryable instead of delivering a membership.',
};

const projectTransportError = (input: any, userId: string | number) => ({
  error: `Zendesk GET https://${input.destination.Config.domain}.zendesk.com/api/v2/users/${userId}/organization_memberships.json failed with status 500`,
  statTags: {
    destType: 'ZENDESK',
    ...(input.metadata.destinationId ? { destinationId: input.metadata.destinationId } : {}),
    workspaceId,
    errorCategory: 'network',
    errorType: 'retryable',
    feature: 'router',
    implementation: 'native',
    module: 'destination',
  },
  statusCode: 500,
  metadata: [input.metadata],
  destination: input.destination,
  batched: false,
});

const parityCase = (source: any, kind: 'processor' | 'router', index: number) => {
  const unmatched: string[] = [];
  const sourceInputs =
    kind === 'processor' ? source.input.request.body : source.input.request.body.input;
  const sourceOutputs =
    kind === 'processor' ? source.output.response.body : source.output.response.body.output;
  const inputs = sourceInputs.map((input: any) => ({
    ...input,
    metadata: { ...input.metadata, jobId: input.metadata?.jobId ?? 10_000 + index, workspaceId },
  }));
  const expected = inputs.map((input: any, job: number) => {
    const legacy =
      kind === 'processor'
        ? sourceOutputs.find((item: any) => item.metadata?.jobId === input.metadata.jobId) ||
          sourceOutputs[0]
        : sourceOutputs[job];
    if (legacy.error) return projectError(legacy, input);
    if (input.message.type === 'identify') {
      return {
        metadata: [input.metadata],
        destination: input.destination,
        batched: false,
        statusCode: 299,
      };
    }
    const request = legacy.batchedRequest?.[0] || legacy.batchedRequest || legacy.output;
    if ((kind === 'processor' && index === 3) || (kind === 'router' && index === 1)) {
      return projectTransportError(input, request.body.JSON.organization_membership.user_id);
    }
    const projected = projectRequest(request);
    return {
      batchedRequest: projected,
      metadata: [input.metadata],
      destination: input.destination,
      batched: true,
      statusCode: 200,
    };
  });
  return frameworkCase({
    id: `zendesk-parity-${kind}-${index}`,
    description: `[framework parity] ${kind} ${index}: ${source.description}`,
    comment: deviations[`${kind}-${index}`],
    inputs,
    output: expected,
    mockFns: (mock: MockAxiosAdapter) => {
      mock.resetHistory();
      inputs.forEach(clearFieldKeys);
      // Legacy search fixtures use literal @ in query strings. The framework encodes
      // it, so replay the same legacy responses against the encoded URL.
      searchCalls.forEach((call) => {
        const url = new URL(call.httpReq.url);
        const email = url.searchParams.get('query');
        if (email) {
          overrideGet(
            mock,
            `${url.origin}${url.pathname}?query=${encodeURIComponent(email)}`,
            call.httpRes,
          );
        }
      });
      const domain = inputs[0]?.destination?.Config?.domain;
      if (kind === 'processor' && index === 24) {
        // The processor fixture asserts the emitted upsert request, so its empty 200 mock
        // has no user ID. A request-free Identify consumes that response during transform.
        const successfulUpsert = networkCallsData.find(
          (call) =>
            call.httpReq.method === 'POST' &&
            call.httpReq.url.endsWith('/users/create_or_update.json') &&
            call.httpRes.data?.user?.id,
        );
        if (!successfulUpsert) throw new Error('Missing captured Zendesk user-upsert response');
        const url = `https://${domain}.zendesk.com/api/v2/users/create_or_update.json`;
        const handlers = (
          mock as unknown as {
            handlers: { post: Parameters<MockAxiosAdapter['onPost']>[] };
          }
        ).handlers.post;
        const existing = handlers.find((handler) => handler[0] === url);
        if (!existing) throw new Error('Missing legacy Zendesk user-upsert mock');
        // Match the registered request exactly so axios-mock-adapter replaces its
        // empty response for this case, while keeping the legacy request fixture.
        mock
          .onPost(existing[0], existing[1], existing[2])
          .reply(successfulUpsert.httpRes.status || 200, successfulUpsert.httpRes.data);
      }
      if (
        domain &&
        inputs[0]?.message?.type?.toLowerCase() === 'identify' &&
        inputs[0]?.destination?.Config?.removeUsersFromOrganization
      ) {
        const membership = networkCallsData.find(
          (call) =>
            call.httpReq.method === 'GET' &&
            call.httpReq.url.includes('/users/900113780483/organization_memberships.json') &&
            call.httpRes.data?.organization_memberships,
        );
        if (membership) {
          overrideGet(mock, membership.httpReq.url, membership.httpRes);
        }
      }
      if (domain && inputs[0]?.message?.type?.toLowerCase() === 'group') {
        const output = sourceOutputs[0];
        const delivered = output?.batchedRequest?.[0] || output?.batchedRequest || output?.output;
        const userId = delivered?.body?.JSON?.organization_membership?.user_id;
        if (userId) {
          const membershipUrl = `https://${domain}.zendesk.com/api/v2/users/${userId}/organization_memberships.json`;
          const failed =
            (kind === 'processor' && index === 3) || (kind === 'router' && index === 1);
          const legacyFailure = networkCallsData.find(
            (call) =>
              call.httpReq.method === 'GET' &&
              call.httpReq.url ===
                `https://${domain}.zendesk.com/api/v2//users/${userId}/organization_memberships.json` &&
              call.httpRes.error,
          );
          overrideGet(
            mock,
            membershipUrl,
            failed
              ? legacyFailure?.httpRes || { error: 'Request failed' }
              : { status: 200, data: { organization_memberships: [], next_page: null } },
          );
        }
      }
      if (kind === 'processor' && [21, 22].includes(index)) {
        const identityUrls = ['/users/911113781483/identities', '/users/911113781481/identities'];
        const actualIds = [9111137804831, 8111137804831];
        const identity = networkCallsData.find(
          (call) =>
            call.httpReq.method === 'GET' && call.httpReq.url.endsWith(identityUrls[index - 21]),
        );
        if (identity) {
          const actualUrl = `https://${domain}.zendesk.com/api/v2/users/${actualIds[index - 21]}/identities`;
          overrideGet(mock, actualUrl, identity.httpRes);
          const identityIds =
            identity.httpRes.data?.identities?.map((item: { id: number }) => item.id) || [];
          identityIds.forEach((id: number) => {
            mock
              .onPut(`${actualUrl}/${id}`)
              .reply(identityUpdate?.httpRes.status || 200, identityUpdate?.httpRes.data);
          });
        }
      }
      rejectUnmatched(mock, unmatched);
    },
    assertMockCalls: (adapters: MockAxiosAdapter[]) => {
      const calls = callsMade(adapters);
      expect(unmatched).toEqual([]);
      expect(callPaths(adapters)).toEqual(expectedCalls[`zendesk-parity-${kind}-${index}`]);
      if (kind === 'processor' && index === 15) {
        expect(calls.filter((call) => call.method?.toLowerCase() === 'delete')).toHaveLength(0);
      }
      if ((kind === 'processor' && index === 3) || (kind === 'router' && index === 1)) {
        expect(
          calls.filter((call) => call.url?.includes('organization_memberships.json')),
        ).toHaveLength(1);
      }
    },
    teardownFns: (adapters: MockAxiosAdapter[], baselineMocks) => {
      adapters.forEach((adapter) => {
        adapter.resetHandlers();
        registerAxiosMocks(adapter, baselineMocks);
      });
    },
  });
};

export const data = [
  ...processorCases.map((item, index) => parityCase(item, 'processor', index)),
  ...routerCases.slice(0, 3).map((item, index) => parityCase(item, 'router', index)),
];

const variant = (source: any, id: string, description: string, mutate: (message: any) => void) => {
  const fixture = structuredClone({ input: source.input, output: source.output });
  const result = { ...source, id, description: `[framework parity] ${description}` };
  result.input = fixture.input;
  result.output = fixture.output;
  mutate(result.input.request.body.input[0].message);
  const originalAssert = result.assertMockCalls;
  result.assertMockCalls = (adapters: MockAxiosAdapter[]) => {
    originalAssert?.(adapters);
    expect(callPaths(adapters)).toEqual(expectedCalls[id]);
  };
  return result;
};

const alreadyMember = variant(
  parityCase(processorCases[3], 'processor', 3),
  'zendesk-parity-already-member',
  'existing membership returns request-free 299',
  () => {},
);
alreadyMember.comment = deviations['already-member'];
alreadyMember.output.response.body.output = [
  {
    metadata: [alreadyMember.input.request.body.input[0].metadata],
    destination: alreadyMember.input.request.body.input[0].destination,
    batched: false,
    statusCode: 299,
  },
];
const membershipMock = alreadyMember.mockFns;
alreadyMember.mockFns = (mock: MockAxiosAdapter) => {
  membershipMock(mock);
  overrideGet(
    mock,
    'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    {
      status: 200,
      data: {
        organization_memberships: [{ organization_id: 900001329943 }],
        next_page: null,
      },
    },
  );
};
data.push(alreadyMember);

for (const [kind, index, type] of [
  ['processor', 3, 'Group'],
  ['processor', 10, 'Track'],
] as const) {
  data.push(
    variant(
      parityCase(processorCases[index], kind, index),
      `zendesk-parity-capitalized-${type.toLowerCase()}`,
      `capitalized ${type} follows the legacy path`,
      (message) => {
        message.type = type;
      },
    ),
  );
}

const unknownType = variant(
  parityCase(processorCases[13], 'processor', 13),
  'zendesk-parity-constructor',
  'constructor is rejected as an unknown type',
  (message) => {
    message.type = 'constructor';
  },
);
unknownType.output.response.body.output[0].error = 'Event type constructor is not supported';
data.push(unknownType);

data.push(
  variant(
    parityCase(processorCases[19], 'processor', 19),
    'zendesk-parity-null-traits',
    'null group traits use the legacy 400',
    (message) => {
      message.traits = null;
    },
  ),
);

const frameworkVariant = ({
  templateIndex,
  id,
  description,
  mutateInput,
  mutateOutput,
  mockFns,
  assertMockCalls,
}: {
  templateIndex: number;
  id: string;
  description: string;
  mutateInput?: (input: any) => void;
  mutateOutput?: (output: any) => void;
  mockFns?: (mock: MockAxiosAdapter) => void;
  assertMockCalls?: (adapters: MockAxiosAdapter[]) => void;
}) => {
  const unmatched: string[] = [];
  const template = frameworkData[templateIndex];
  const input = structuredClone(template.input.request.body.input[0]);
  const output = structuredClone(template.output.response.body.output[0]);
  input.metadata.jobId = 2_000 + data.length;
  input.metadata.destinationId = id;
  input.destination.ID = id;
  mutateInput?.(input);
  output.metadata = [input.metadata];
  output.destination = input.destination;
  mutateOutput?.(output);
  return frameworkCase({
    id,
    description: `[framework parity] ${description}`,
    inputs: [input],
    output: [output],
    mockFns: (mock) => {
      mock.resetHistory();
      clearFieldKeys(input);
      template.mockFns?.(mock);
      mockFns?.(mock);
      rejectUnmatched(mock, unmatched);
    },
    assertMockCalls: (adapters) => {
      expect(unmatched).toEqual([]);
      expect(callPaths(adapters)).toEqual(expectedCalls[id]);
      assertMockCalls?.(adapters);
    },
    teardownFns: (adapters, baselineMocks) => {
      adapters.forEach((adapter) => {
        adapter.resetHandlers();
        registerAxiosMocks(adapter, baselineMocks);
      });
    },
  });
};

const url = 'https://rudderlabshelp.zendesk.com/api/v2/';
const expectedError = (
  output: any,
  error: string,
  category: 'network' | 'dataValidation',
  instrumentation = false,
) => {
  delete output.batchedRequest;
  output.batched = false;
  output.statusCode = 400;
  output.error = error;
  output.statTags = {
    destType: 'ZENDESK',
    destinationId: output.metadata[0].destinationId,
    workspaceId,
    errorCategory: category,
    errorType: category === 'network' ? 'aborted' : 'instrumentation',
    feature: 'router',
    implementation: 'native',
    ...(instrumentation ? { meta: 'instrumentation' } : {}),
    module: 'destination',
  };
};
data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-capitalized-identify',
    description: 'capitalized Identify completes the same user write',
    mutateInput: (input) => {
      input.message.type = 'Identify';
    },
    assertMockCalls: (adapters) => {
      const posts = adapters.flatMap((adapter) => adapter.history.post || []);
      expect(posts.filter((call) => call.url === `${url}users/create_or_update.json`)).toHaveLength(
        1,
      );
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-numeric-identify',
    description: 'numeric identify user ID stays numeric in both external ID fields',
    mutateInput: (input) => {
      input.message.userId = 123;
    },
    assertMockCalls: (adapters) => {
      const upsert = callsMade(adapters).find(
        (call) => call.method === 'post' && call.url === `${url}users/create_or_update.json`,
      );
      expect(JSON.parse(upsert?.data).user).toMatchObject({
        external_id: 123,
        user_fields: { id: 123 },
      });
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-zero-user-group',
    description: 'zero user ID takes the organization-only group path',
    mutateInput: (input) => {
      input.message.userId = 0;
      input.destination.Config.sendGroupCallsWithoutUserId = true;
    },
    mutateOutput: (output) => {
      output.batchedRequest.endpoint = `${url}organizations/create_or_update.json`;
      output.batchedRequest.endpointPath = '/organizations/create_or_update.json';
      output.batchedRequest.body.JSON = {
        organization: {
          name: 'Org',
          external_id: 'group-124',
          organization_fields: { id: 'group-124' },
        },
      };
    },
    assertMockCalls: (adapters) =>
      expect(callsMade(adapters).map((call) => `${call.method} ${call.url}`)).toEqual([
        `get ${url}organization_fields.json`,
      ]),
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-org-upsert-failure',
    description: 'failed organization upsert stops before user search or create',
    mockFns: (mock) =>
      mock
        .onPost(`${url}organizations/create_or_update.json`)
        .reply(422, { error: 'Duplicate name' }),
    mutateOutput: (output) =>
      expectedError(
        output,
        "Couldn't create user membership for user having external id abcd-124 as Organization Org wasn't created",
        'network',
        true,
      ),
    assertMockCalls: (adapters) => {
      expect(callsMade(adapters).map((call) => `${call.method} ${call.url}`)).toEqual([
        `get ${url}organization_fields.json`,
        `post ${url}organizations/create_or_update.json`,
      ]);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-search-403-creates-user',
    description: 'group treats a 403 user search as not found and creates the user',
    mutateInput: (input) => {
      input.message.context.traits.name = 'New User';
    },
    mockFns: (mock) => {
      overrideGet(mock, `${url}users/search.json?query=example124%40email.com`, {
        status: 403,
        data: { error: 'Denied' },
      });
      mock
        .onPost(`${url}users/create_or_update.json`)
        .reply(200, { user: { id: 900113780483, email: 'example124@email.com' } });
    },
    assertMockCalls: (adapters) => {
      const calls = callsMade(adapters);
      expect(calls.filter((call) => call.url === `${url}users/create_or_update.json`)).toHaveLength(
        1,
      );
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-user-not-found',
    description: 'group without a found user or create traits returns User not found',
    mutateInput: (input) => {
      input.message.context.traits = {};
    },
    mutateOutput: (output) => expectedError(output, 'User not found', 'dataValidation'),
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-create-user-failure',
    description: 'group user creation failure keeps legacy 400 message',
    mutateInput: (input) => {
      input.message.context.traits.name = 'New User';
    },
    mockFns: (mock) => {
      overrideGet(mock, `${url}users/search.json?query=example124%40email.com`, {
        status: 200,
        data: { count: 0, users: [] },
      });
      mock.onPost(`${url}users/create_or_update.json`).reply(422, { error: 'Invalid' });
    },
    mutateOutput: (output) =>
      expectedError(output, "Couldn't find user: New User", 'network', true),
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-group-field-create',
    description: 'group creates id and details fields and trait id overrides group id',
    mutateInput: (input) => {
      input.message.traits.id = 'trait-org-id';
      input.message.traits.details = 'detail value';
    },
    mockFns: (mock) => mock.onPost(`${url}organization_fields.json`).reply(200, {}),
    assertMockCalls: (adapters) => {
      const calls = callsMade(adapters);
      expect(
        calls.filter(
          (call) => call.url === `${url}organization_fields.json` && call.method === 'post',
        ),
      ).toHaveLength(2);
      const org = calls.find((call) => call.url === `${url}organizations/create_or_update.json`);
      expect(JSON.parse(org?.data).organization.organization_fields).toEqual({
        id: 'trait-org-id',
        details: 'detail value',
      });
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-identify-field-create-403',
    description: 'field create 403 still includes the trait in user upsert',
    mutateInput: (input) => {
      input.message.traits.custom = 'retained';
    },
    mockFns: (mock) => mock.onPost(`${url}user_fields.json`).reply(403, { error: 'Denied' }),
    assertMockCalls: (adapters) => {
      const calls = callsMade(adapters);
      expect(
        calls.filter((call) => call.url === `${url}user_fields.json` && call.method === 'post'),
      ).toHaveLength(1);
      const user = calls.find((call) => call.url === `${url}users/create_or_update.json`);
      expect(JSON.parse(user?.data).user.user_fields.custom).toBe('retained');
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-malformed-field-entry',
    description: 'field list ignores an entry with no key and still creates the missing field',
    mutateInput: (input) => {
      input.message.traits.custom = 'value';
    },
    mockFns: (mock) => {
      overrideGet(mock, `${url}user_fields.json`, {
        status: 200,
        data: { user_fields: [{}], next_page: null },
      });
      mock.onPost(`${url}user_fields.json`).reply(200, {});
    },
    assertMockCalls: (adapters) =>
      expect(
        callsMade(adapters).filter(
          (call) => call.method === 'post' && call.url === `${url}user_fields.json`,
        ),
      ).toHaveLength(1),
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-no-upsert-id-org-removal',
    description: 'organization removal still runs after a user upsert with no id',
    mutateInput: (input) => {
      input.message.traits.company = { id: 98, remove: true };
      input.destination.Config.removeUsersFromOrganization = true;
      input.destination.Config.searchByExternalId = true;
    },
    mockFns: (mock) => {
      mock.onPost(`${url}users/create_or_update.json`).reply(200, { user: {} });
      mock
        .onGet(`${url}users/search.json?query=n%40example.com`)
        .reply(200, { users: [{ id: 900113780483 }], count: 1 });
      overrideGet(mock, `${url}users/900113780483/organization_memberships.json`, {
        status: 200,
        data: { organization_memberships: [{ id: 123, organization_id: 98 }] },
      });
      mock.onDelete(`${url}users/900113780483/organization_memberships/123.json`).reply(200, {});
    },
    assertMockCalls: (adapters) => {
      const calls = callsMade(adapters);
      expect(calls.filter((call) => call.url?.includes('/identities'))).toHaveLength(0);
      expect(
        calls.filter(
          (call) =>
            call.method === 'delete' && call.url?.includes('organization_memberships/123.json'),
        ),
      ).toHaveLength(1);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 2,
    id: 'zendesk-parity-capitalized-track-create-failure',
    description: 'capitalized Track uses track user-create error message',
    mutateInput: (input) => {
      input.message.type = 'Track';
      input.message.context.traits.name = 'New User';
    },
    mockFns: (mock) => {
      overrideGet(mock, `${url}users/search.json?query=example124%40email.com`, {
        status: 200,
        data: { count: 0, users: [] },
      });
      mock.onPost(`${url}users/create_or_update.json`).reply(422, { error: 'Invalid' });
    },
    mutateOutput: (output) =>
      expectedError(
        output,
        "Failed to fetch user with email: example124@email.com due to Couldn't find user: New User",
        'network',
      ),
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-numeric-group',
    description: 'numeric group ID and null user ID take the organization-only path',
    mutateInput: (input) => {
      input.message.userId = null;
      input.message.groupId = 123;
      input.message.context = { traits: null };
      input.destination.Config.sendGroupCallsWithoutUserId = 'true';
    },
    mutateOutput: (output) => {
      output.batchedRequest.endpoint = `${url}organizations/create_or_update.json`;
      output.batchedRequest.endpointPath = '/organizations/create_or_update.json';
      output.batchedRequest.body.JSON = {
        organization: { name: 'Org', external_id: 123, organization_fields: { id: 123 } },
      };
    },
    assertMockCalls: (adapters) => {
      expect(adapters.flatMap((adapter) => adapter.history.post || [])).toHaveLength(0);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-field-list-403',
    description: 'field-list 403 leaves the custom trait on the user upsert',
    mutateInput: (input) => {
      input.message.traits.custom = 'v';
    },
    mockFns: (mock) =>
      overrideGet(mock, `${url}user_fields.json`, { status: 403, data: { error: 'Denied' } }),
    assertMockCalls: (adapters) => {
      const upserts = adapters
        .flatMap((adapter) => adapter.history.post || [])
        .filter((call) => call.url === `${url}users/create_or_update.json`);
      expect(upserts).toHaveLength(1);
      expect(JSON.parse(upserts[0].data).user.user_fields.custom).toBe('v');
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-identities-403',
    description: 'identities GET failure still acknowledges the identify',
    mutateInput: (input) => {
      input.destination.Config.searchByExternalId = true;
    },
    mockFns: (mock) =>
      overrideGet(mock, `${url}users/900113780483/identities`, {
        status: 403,
        data: { error: 'Denied' },
      }),
    assertMockCalls: (adapters) => {
      const calls = adapters.flatMap((adapter) => Object.values(adapter.history).flat());
      expect(
        calls.filter((call) => call.url === `${url}users/900113780483/identities`),
      ).toHaveLength(1);
      expect(
        calls.filter((call) => ['put', 'delete'].includes(call.method?.toLowerCase() || '')),
      ).toHaveLength(0);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 0,
    id: 'zendesk-parity-upsert-without-id',
    description: 'a 2xx upsert without user ID acknowledges without follow-up writes',
    mutateInput: (input) => {
      input.destination.Config.searchByExternalId = true;
    },
    mockFns: (mock) => mock.onPost(`${url}users/create_or_update.json`).reply(200, { user: {} }),
    assertMockCalls: (adapters) => {
      const calls = adapters.flatMap((adapter) => Object.values(adapter.history).flat());
      expect(calls.filter((call) => call.url?.includes('/identities'))).toHaveLength(0);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 2,
    id: 'zendesk-parity-found-user-email',
    description: 'found track user keeps event email and accepts a numeric event',
    mutateInput: (input) => {
      input.message.context.traits.email = 'secondary-parity@example.com';
      input.message.event = 123;
      input.message.properties = null;
    },
    mutateOutput: (output) => {
      output.batchedRequest.body.JSON.event.description = 123;
      output.batchedRequest.body.JSON.event.type = 123;
      output.batchedRequest.body.JSON.event.properties = null;
      output.batchedRequest.body.JSON.profile.type = 123;
      output.batchedRequest.body.JSON.profile.identifiers[0].value = 'secondary-parity@example.com';
    },
    mockFns: (mock) =>
      mock
        .onGet(`${url}users/search.json?query=secondary-parity%40example.com`)
        .reply(200, { users: [{ id: 900113780483, email: 'primary-parity@example.com' }] }),
    assertMockCalls: (adapters) => {
      const calls = adapters.flatMap((adapter) => Object.values(adapter.history).flat());
      expect(
        calls.filter(
          (call) => call.url === `${url}users/search.json?query=secondary-parity%40example.com`,
        ),
      ).toHaveLength(1);
      expect(calls.filter((call) => call.method?.toLowerCase() === 'post')).toHaveLength(0);
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 2,
    id: 'zendesk-parity-created-user-email',
    description: 'new track user uses the created email',
    mutateInput: (input) => {
      input.message.context.traits.email = 'new-parity@example.com';
    },
    mutateOutput: (output) => {
      output.batchedRequest.body.JSON.profile.identifiers[0].value = 'created-parity@example.com';
    },
    mockFns: (mock) => {
      mock
        .onGet(`${url}users/search.json?query=new-parity%40example.com`)
        .reply(200, { users: [], count: 0 });
      mock
        .onPost(`${url}users/create_or_update.json`)
        .reply(200, { user: { id: 900113780483, email: 'created-parity@example.com' } });
    },
    assertMockCalls: (adapters) => {
      const posts = adapters.flatMap((adapter) => adapter.history.post || []);
      expect(posts.filter((call) => call.url === `${url}users/create_or_update.json`)).toHaveLength(
        1,
      );
    },
  }),
);

const missingType = variant(
  parityCase(processorCases[13], 'processor', 13),
  'zendesk-parity-missing-type',
  'missing event type has the legacy unsupported-event error',
  (message) => {
    delete message.type;
  },
);
missingType.output.response.body.output[0].error = 'Event type undefined is not supported';
data.push(missingType);

data.push(
  frameworkVariant({
    templateIndex: 1,
    id: 'zendesk-parity-group-field-create-403',
    description: 'organization field create 403 retains its trait value',
    mutateInput: (input) => {
      input.message.traits.denied = 'retained';
    },
    mockFns: (mock) =>
      mock.onPost(`${url}organization_fields.json`).reply(403, { error: 'Denied' }),
    assertMockCalls: (adapters) => {
      const calls = callsMade(adapters);
      expect(
        calls.filter(
          (call) => call.method === 'post' && call.url === `${url}organization_fields.json`,
        ),
      ).toHaveLength(1);
      const org = calls.find((call) => call.url === `${url}organizations/create_or_update.json`);
      expect(JSON.parse(org?.data).organization.organization_fields.denied).toBe('retained');
    },
  }),
);

data.push(
  frameworkVariant({
    templateIndex: 2,
    id: 'zendesk-parity-track-count-zero',
    description: 'track creates a user when count is zero even if users has a first entry',
    mutateInput: (input) => {
      input.message.context.traits.email = 777;
    },
    mutateOutput: (output) => {
      output.batchedRequest.body.JSON.profile.identifiers[0].value = 'created@example.com';
    },
    mockFns: (mock) => {
      mock.onGet(`${url}users/search.json?query=777`).reply(200, { count: 0, users: [{ id: 11 }] });
      mock
        .onPost(`${url}users/create_or_update.json`)
        .reply(200, { user: { id: 900113780483, email: 'created@example.com' } });
    },
    assertMockCalls: (adapters) => {
      expect(
        callsMade(adapters).filter(
          (call) => call.method === 'post' && call.url === `${url}users/create_or_update.json`,
        ),
      ).toHaveLength(1);
    },
  }),
);
