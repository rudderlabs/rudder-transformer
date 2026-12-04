import { data as processorCases } from '../processor/data';
import { data as routerCases } from '../router/data';
import { frameworkCase, workspaceId } from '../router/frameworkData';

// These legacy cases use only the shared Zendesk HTTP fixtures in network.ts.
// Cases needing per-case mock overrides are covered by the framework unit tests.
const processorIndexes = [0, 1, 2, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24];
const routerIndexes = [0];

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
    return {
      batchedRequest: projectRequest(request),
      metadata: [input.metadata],
      destination: input.destination,
      batched: true,
      statusCode: 200,
    };
  });
  return frameworkCase({
    id: `zendesk-parity-${kind}-${index}`,
    description: `[framework parity] ${kind} ${index}: ${source.description}`,
    inputs,
    output: expected,
  });
};

export const data = [
  ...processorIndexes.map((index) => parityCase(processorCases[index], 'processor', index)),
  ...routerIndexes.map((index) => parityCase(routerCases[index], 'router', index)),
];
