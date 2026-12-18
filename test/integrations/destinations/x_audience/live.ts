import axios from 'axios';
import { createHash } from 'crypto';
import { Agent } from 'https';
import { getAuthHeaderForRequest } from '../../../../src/v0/destinations/twitter_ads/util';
import { BASE_URL } from '../../../../src/v0/destinations/x_audience/config';
import type { LiveScenario, LiveSpec, RunContext } from '../../live/types';

const agent = new Agent({ keepAlive: false });

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

type Fields = Record<string, string>;

// `handle` is left out: X answers 403 unless the ads account is allowed to use it.
const rawUser =
  (entity: string) =>
  (ctx: RunContext): Fields => ({
    email: ctx.email(entity),
    phone_number: '+12025550123', // reserved for fiction
    device_id: ctx.identity(`${entity}-device`),
    partner_user_id: ctx.identity(`${entity}-partner`),
  });

// partner_user_id is the only identifier X takes unhashed.
const hashedUser =
  (entity: string) =>
  (ctx: RunContext): Fields =>
    Object.fromEntries(
      Object.entries(rawUser(entity)(ctx)).map(([field, value]) => [
        field,
        field === 'partner_user_id' ? value : sha256(value),
      ]),
    );

// X rejects timestamps with milliseconds.
const timestamp = (ctx: RunContext, offset: string): string =>
  ctx.now(offset).replace(/\.\d+Z$/, 'Z');

const record = (
  ctx: RunContext,
  action: 'insert' | 'update' | 'delete',
  fields: Fields,
): Record<string, unknown> => ({
  type: 'record',
  action,
  channel: 'sources',
  userId: ctx.identity('user'),
  recordId: ctx.identity('record'),
  context: { sources: { job_run_id: ctx.runId, task_run_id: ctx.runId, version: 'live' } },
  fields,
});

// X has no endpoint to list audience members, so teardown deletes by identifier.
const removeUsers =
  (...entities: string[]) =>
  async (ctx: RunContext): Promise<void> => {
    const users = entities.map((entity) =>
      Object.fromEntries(
        Object.entries(hashedUser(entity)(ctx)).map(([field, value]) => [field, [value]]),
      ),
    );
    const { config, secret } = ctx.liveSecret;
    const url = BASE_URL.replace(
      ':account_id',
      String(Object.values(JSON.parse(String(config.accountId)))[0]),
    ).replace(':audience_id', String(config.audienceId));
    const { Authorization } = getAuthHeaderForRequest({ url, method: 'POST', body: {} }, secret);
    const response = await axios.post(url, [{ operation_type: 'Delete', params: { users } }], {
      headers: { Authorization, 'Content-Type': 'application/json' },
      httpsAgent: agent,
      timeout: 15000,
      validateStatus: () => true,
    });
    if (response.status >= 300) {
      throw new Error(`[live:x_audience] cleanup failed (HTTP ${response.status})`);
    }
  };

const withoutHashing = (base: Record<string, unknown>) => ({ ...base, enableHash: false });

// An upload is all or nothing, so a 2xx means X accepted every user in the request.
const scenarios = [
  {
    id: 'x-audience-add-remove-hashed-by-rudderstack',
    description: 'enableHash on: raw identifiers are hashed, added in one request, then removed',
    cleanup: removeUsers('a', 'b'),
    steps: [
      {
        stepType: 'pipeline',
        name: 'insert and update share one request',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        seed: (ctx) => [
          record(ctx, 'insert', rawUser('a')(ctx)),
          record(ctx, 'update', rawUser('b')(ctx)),
        ],
      },
      {
        stepType: 'pipeline',
        name: 'remove both users',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        seed: (ctx) => [
          record(ctx, 'delete', rawUser('a')(ctx)),
          record(ctx, 'delete', rawUser('b')(ctx)),
        ],
      },
    ],
  },
  {
    id: 'x-audience-pre-hashed-mixed-operations',
    description: 'enableHash off: pre-hashed identifiers; add and remove travel in one request',
    configOverride: withoutHashing,
    cleanup: removeUsers('a', 'b'),
    steps: [
      {
        stepType: 'pipeline',
        name: 'add a user',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        seed: (ctx) => record(ctx, 'insert', hashedUser('a')(ctx)),
      },
      {
        stepType: 'pipeline',
        name: 'add one user and remove another',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        seed: (ctx) => [
          record(ctx, 'insert', hashedUser('b')(ctx)),
          record(ctx, 'delete', hashedUser('a')(ctx)),
        ],
      },
    ],
  },
  {
    id: 'x-audience-membership-window',
    description: 'users with different windows become separate operations in one request',
    cleanup: removeUsers('a', 'b'),
    steps: [
      {
        stepType: 'pipeline',
        name: 'add users with and without a window',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        seed: (ctx) => [
          record(ctx, 'insert', {
            ...rawUser('a')(ctx),
            effective_at: timestamp(ctx, '+1h'),
            expires_at: timestamp(ctx, '+2d'),
          }),
          record(ctx, 'insert', rawUser('b')(ctx)),
        ],
      },
    ],
  },
  {
    id: 'x-audience-invalid-timestamp',
    description: 'X rejects a malformed expires_at, which fails every record in the request',
    cleanup: removeUsers('a', 'b'),
    steps: [
      {
        stepType: 'pipeline',
        name: 'add a valid user next to one with a malformed expires_at',
        expectedOutputs: 1,
        expectedProxyRequests: 1,
        expectedFailure: { items: [0, 1] },
        seed: (ctx) => [
          record(ctx, 'insert', rawUser('a')(ctx)),
          record(ctx, 'insert', { ...rawUser('b')(ctx), expires_at: 'not-a-timestamp' }),
        ],
      },
    ],
  },
] satisfies LiveScenario[];

export const live = {
  enabled: true,
  // OAuth 1.0a tokens don't expire, so there is nothing for rudder-auth to refresh.
  authType: 'custom',
  resolveConfig: (s) => ({ enableHash: true, ...s.config }),
  scenarios,
} satisfies LiveSpec;

export default live;
