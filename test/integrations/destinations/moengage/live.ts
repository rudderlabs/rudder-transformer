import axios from 'axios';
import { Agent } from 'https';
import type { LiveSpec, RunContext } from '../../live/types';
import { endpoints } from '../../../../src/v0/destinations/moengage/config';

// Credentials: LIVE_SECRET_MOENGAGE = {"authType":"apiKey","config":{"apiId":"...","apiKey":"...","region":"US"}}
// The key also needs MoEngage's Get User and Delete User scopes for read-back and cleanup.

const TRACK_EVENT = 'CI Order Completed';
const agent = new Agent({ keepAlive: false });

const postToMoEngage = async (ctx: RunContext, path: string, body: Record<string, unknown>) => {
  const { apiId, apiKey, region } = ctx.liveSecret.config as Record<string, string>;
  const { origin } = new URL(endpoints[region].track);
  try {
    const { data } = await axios.post(`${origin}/v1/${path}?app_id=${apiId}`, body, {
      auth: { username: apiId, password: apiKey },
      httpsAgent: agent,
      timeout: 15000,
    });
    return data;
  } catch (err) {
    // The raw Axios error carries the API key, and the live runner logs cleanup errors in full.
    const reason = axios.isAxiosError(err) ? (err.response?.status ?? err.code) : 'unknown error';
    throw new Error(`MoEngage ${path} request failed: ${reason}`);
  }
};

const verifyUser = async (ctx: RunContext, userId: string, expected: Record<string, unknown>) => {
  const response = await postToMoEngage(ctx, 'customers/export', {
    data: {
      identifiers: [{ identifier_type: 'customer_id', identifier: userId }],
      user_fields_to_export: ['customer_id', ...Object.keys(expected)],
    },
  });
  expect(response.data.users[0]?.user_attributes).toMatchObject({
    customer_id: userId,
    ...expected,
  });
};

const deleteUser = async (ctx: RunContext, userId: string) => {
  await postToMoEngage(ctx, 'customer/delete', {
    identity_type: 'customer_id',
    identity_value: userId,
  });
};

const userAttributes = (ctx: RunContext) => ({ first_name: 'CI', last_name: ctx.runId });

const identify = (ctx: RunContext, userId: string) => ({
  type: 'identify',
  userId,
  timestamp: ctx.now(),
  traits: userAttributes(ctx),
});

const track = (ctx: RunContext, eventId: string | number) => ({
  type: 'track',
  event: TRACK_EVENT,
  userId: ctx.identity('user'),
  timestamp: ctx.now(),
  properties: { event_id: eventId, item: { name: 'book' } },
});

export const live: LiveSpec = {
  enabled: true,
  authType: 'apiKey',
  resolveConfig: (s) => ({ useObjectData: false, ...s.config }),
  scenarios: [
    {
      id: 'moengage-identify-device',
      description: 'Identify with a device token creates the user and registers the device',
      cleanup: (ctx) => deleteUser(ctx, ctx.identity('user')),
      steps: [
        {
          stepType: 'pipeline',
          name: 'identify with device',
          expectedOutputs: 1,
          expectedProxyRequests: 2,
          seed: (ctx) => ({
            ...identify(ctx, ctx.identity('user')),
            context: { device: { type: 'android', token: ctx.identity('device') } },
          }),
        },
      ],
      verify: { check: (ctx) => verifyUser(ctx, ctx.identity('user'), userAttributes(ctx)) },
    },
    // MoEngage answers 200 to every dedup_id and has no API to read events back, so this proves
    // delivery only. Whether the repeated event was dropped is visible only in their dashboard.
    ...[false, true].map((useObjectData) => ({
      id: `moengage-track-deduplication-key${useObjectData ? '-object-data' : ''}`,
      description: `Track with string, repeated and numeric event ids is delivered (useObjectData: ${useObjectData})`,
      configOverride: (base: Record<string, unknown>) => ({
        ...base,
        useObjectData,
        deduplicationKey: 'properties.event_id',
      }),
      cleanup: (ctx: RunContext) => deleteUser(ctx, ctx.identity('user')),
      steps: [
        {
          stepType: 'pipeline' as const,
          name: 'track',
          expectedOutputs: 3,
          expectedProxyRequests: 3,
          seed: (ctx: RunContext) => [track(ctx, ctx.runId), track(ctx, ctx.runId), track(ctx, 42)],
        },
      ],
      verify: { check: (ctx: RunContext) => verifyUser(ctx, ctx.identity('user'), {}) },
    })),
    // Delivery only: a merge accepted by MoEngage was still not visible in Get User after 13s.
    {
      id: 'moengage-alias',
      description: 'Alias for two existing users is delivered',
      cleanup: async (ctx) => {
        await deleteUser(ctx, ctx.identity('user'));
        await deleteUser(ctx, ctx.identity('previous'));
      },
      steps: [
        {
          stepType: 'pipeline',
          name: 'create both users',
          expectedOutputs: 2,
          seed: (ctx) => [
            identify(ctx, ctx.identity('user')),
            identify(ctx, ctx.identity('previous')),
          ],
        },
        {
          stepType: 'pipeline',
          name: 'alias',
          delayBeforeMs: 5000, // users are created asynchronously
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          seed: (ctx) => ({
            type: 'alias',
            userId: ctx.identity('user'),
            previousId: ctx.identity('previous'),
          }),
        },
      ],
    },
  ],
};

export default live;
