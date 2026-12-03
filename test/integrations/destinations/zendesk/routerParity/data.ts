import { data as processorCases } from '../processor/data';
import { data as routerCases } from '../router/data';
import { frameworkCase, frameworkData, workspaceId } from '../router/frameworkData';
import { networkCallsData } from '../network';
import type MockAxiosAdapter from 'axios-mock-adapter';
import { getTestMockData, registerAxiosMocks } from '../../../testUtils';

const baselineMocks = getTestMockData('zendesk');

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
};

const parityCase = (source: any, kind: 'processor' | 'router', index: number) => {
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
      if (kind === 'processor' && [21, 22, 23].includes(index)) {
        const identityUrls = [
          '/users/911113780483/identities',
          '/users/911113781483/identities',
          '/users/911113781481/identities',
        ];
        const identity = networkCallsData.find(
          (call) =>
            call.httpReq.method === 'GET' && call.httpReq.url.endsWith(identityUrls[index - 21]),
        );
        if (identity) {
          overrideGet(mock, identity.httpReq.url, identity.httpRes);
          const identityIds =
            identity.httpRes.data?.identities?.map((item: { id: number }) => item.id) || [];
          identityIds.forEach((id: number) => {
            mock
              .onPut(`${identity.httpReq.url}/${id}`)
              .reply(identityUpdate?.httpRes.status || 200, identityUpdate?.httpRes.data);
          });
        }
      }
    },
    assertMockCalls: (adapters: MockAxiosAdapter[]) => {
      const calls = adapters.flatMap((adapter) =>
        Object.values(adapter.history).flatMap((history) => history),
      );
      if (kind === 'processor' && index === 15) {
        expect(calls.filter((call) => call.method?.toLowerCase() === 'delete')).toHaveLength(0);
      }
      if ((kind === 'processor' && index === 3) || (kind === 'router' && index === 1)) {
        expect(
          calls.filter((call) => call.url?.includes('organization_memberships.json')),
        ).toHaveLength(1);
      }
    },
    teardownFns: (adapters: MockAxiosAdapter[]) => {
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
      template.mockFns?.(mock);
      mockFns?.(mock);
    },
    assertMockCalls,
    teardownFns: (adapters) => {
      adapters.forEach((adapter) => {
        adapter.resetHandlers();
        registerAxiosMocks(adapter, baselineMocks);
      });
    },
  });
};

const url = 'https://rudderlabshelp.zendesk.com/api/v2/';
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
        organization: { name: 'Org', external_id: '123', organization_fields: { id: '123' } },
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
      output.batchedRequest.body.JSON.event.description = '123';
      output.batchedRequest.body.JSON.event.type = '123';
      output.batchedRequest.body.JSON.event.properties = null;
      output.batchedRequest.body.JSON.profile.type = '123';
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
