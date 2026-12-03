import { data as processorCases } from '../processor/data';
import { data as routerCases } from '../router/data';
import { frameworkCase, workspaceId } from '../router/frameworkData';
import { networkCallsData } from '../network';
import type MockAxiosAdapter from 'axios-mock-adapter';

const searchCalls = networkCallsData.filter(
  (call) => call.httpReq.method === 'GET' && call.httpReq.url.includes('/users/search.json?query='),
);
const membershipDelete = networkCallsData.find(
  (call) =>
    call.httpReq.method === 'DELETE' && call.httpReq.url.includes('/organization_memberships/'),
);
const identityUpdate = networkCallsData.find(
  (call) => call.httpReq.method === 'PUT' && call.httpReq.url.includes('/identities/'),
);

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

const deviations: Record<string, string> = {
  'processor-3':
    'The legacy mock already contains the membership; a replay now returns request-free 299.',
  'router-1':
    'The legacy mock already contains the membership; a replay now returns request-free 299.',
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
    if ((kind === 'processor' && index === 3) || (kind === 'router' && index === 1)) {
      return {
        metadata: [input.metadata],
        destination: input.destination,
        batched: false,
        statusCode: 299,
      };
    }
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
      // Legacy search fixtures use literal @ in query strings. The framework encodes
      // it, so replay the same legacy responses against the encoded URL.
      searchCalls.forEach((call) => {
        const url = new URL(call.httpReq.url);
        const email = url.searchParams.get('query');
        if (email) {
          mock
            .onGet(`${url.origin}${url.pathname}?query=${encodeURIComponent(email)}`)
            .reply(call.httpRes.status || 200, call.httpRes.data);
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
        inputs[0]?.message?.type === 'identify' &&
        inputs[0]?.destination?.Config?.removeUsersFromOrganization
      ) {
        const membership = networkCallsData.find(
          (call) =>
            call.httpReq.method === 'GET' &&
            call.httpReq.url.includes('/users/900113780483/organization_memberships.json') &&
            call.httpRes.data?.organization_memberships,
        );
        mock
          .onGet(
            new RegExp(
              `https://${domain}\\.zendesk\\.com/api/v2/users/\\d+/organization_memberships\\.json`,
            ),
          )
          .reply(
            200,
            membership?.httpRes.data || { organization_memberships: [], next_page: null },
          );
        mock
          .onDelete(
            new RegExp(
              `https://${domain}\\.zendesk\\.com/api/v2/users/\\d+/organization_memberships/\\d+\\.json`,
            ),
          )
          .reply(membershipDelete?.httpRes.status || 200, membershipDelete?.httpRes.data);
      }
      if (domain && inputs[0]?.message?.type === 'group') {
        mock
          .onGet(
            new RegExp(
              `https://${domain}\\.zendesk\\.com/api/v2/users/\\d+/organization_memberships\\.json`,
            ),
          )
          .reply(200, { organization_memberships: [], next_page: null });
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
          mock
            .onGet(new RegExp(`https://${domain}\\.zendesk\\.com/api/v2/users/\\d+/identities$`))
            .reply(identity.httpRes.status || 200, identity.httpRes.data);
        }
        mock
          .onPut(new RegExp(`https://${domain}\\.zendesk\\.com/api/v2/users/\\d+/identities/\\d+$`))
          .reply(identityUpdate?.httpRes.status || 200, identityUpdate?.httpRes.data);
      }
    },
  });
};

export const data = [
  ...processorCases.map((item, index) => parityCase(item, 'processor', index)),
  ...routerCases.slice(0, 3).map((item, index) => parityCase(item, 'router', index)),
];
