import { createHash } from 'crypto';
import type { LiveSpec, PipelineStep, RunContext } from '../../live/types';

type OneSignalUser = {
  subscriptions?: { type: string }[];
  properties?: { tags?: Record<string, unknown>; purchases?: Record<string, unknown>[] };
};

// The response lists what OneSignal stored, so no API key is needed to read the user back.
const stored = (check: (user: OneSignalUser) => boolean): PipelineStep['expectedRequests'] => [
  {
    endpoint: /^\/apps\/[^/]+\/users$/,
    accepts: (status, body) => status >= 200 && status < 300 && check(body as OneSignalUser),
  },
];

const storedSubscriptions = (...types: string[]) =>
  stored(
    ({ subscriptions = [] }) =>
      subscriptions
        .map(({ type }) => type)
        .sort()
        .join() === [...types].sort().join(),
  );

const identify = (ctx: RunContext, fields: Record<string, unknown>) => ({
  type: 'identify',
  userId: ctx.identity('user'),
  timestamp: ctx.now(),
  ...fields,
});

export const live = {
  enabled: true,
  authType: 'custom',
  resolveConfig: (s) => ({
    version: 'V2',
    emailDeviceType: true,
    smsDeviceType: true,
    eventAsTags: false,
    ...s.config,
  }),
  // Users stay in the test app: OneSignal deletes them only with an API key.
  scenarios: [
    {
      id: 'one-signal-identify-all-subscriptions',
      description: 'An iOS identify stores push, email and SMS subscriptions',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedRequests: storedSubscriptions('iOSPush', 'Email', 'SMS'),
          seed: (ctx) =>
            identify(ctx, {
              channel: 'mobile',
              context: {
                device: {
                  type: 'iOS',
                  token: createHash('sha256').update(ctx.runId).digest('hex'),
                },
                timezone: 'Europe/Paris',
                location: { latitude: 48.8, longitude: 2.3 },
                traits: { email: ctx.email(), phone: '+14155550100' },
              },
            }),
        },
      ],
    },
    {
      id: 'one-signal-identify-invalid-optional-fields',
      description: 'Invalid phone, timezone and location do not block the valid subscriptions',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedRequests: storedSubscriptions('AndroidPush', 'Email'),
          seed: (ctx) =>
            identify(ctx, {
              channel: 'mobile',
              context: {
                device: { type: 'Android', token: ctx.identity('android-token') },
                timezone: 'GMT+0100',
                location: { latitude: 'north', longitude: 2.3 },
                traits: { email: ctx.email(), phone: '(415) 555-0100' },
              },
            }),
        },
      ],
    },
    {
      id: 'one-signal-identify-v1-device-type',
      description: 'A V1 numeric device type is stored as the matching V2 subscription',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedRequests: storedSubscriptions('AndroidPush'),
          seed: (ctx) =>
            identify(ctx, {
              integrations: {
                one_signal: { deviceType: 1, identifier: ctx.identity('android-token') },
              },
            }),
        },
      ],
    },
    {
      id: 'one-signal-identify-anonymous',
      description: 'An identify without a user ID or alias stores its push subscription',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedRequests: storedSubscriptions('AndroidPush'),
          seed: (ctx) =>
            identify(ctx, {
              userId: undefined,
              anonymousId: ctx.identity('anonymous'),
              channel: 'mobile',
              context: { device: { type: 'Android', token: ctx.identity('anonymous-token') } },
            }),
        },
      ],
    },
    {
      id: 'one-signal-identify-anonymous-web',
      description: 'A web identify without a user ID or alias stores its browser subscription',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedRequests: storedSubscriptions('ChromePush'),
          seed: (ctx) =>
            identify(ctx, {
              userId: undefined,
              anonymousId: ctx.identity('anonymous-web'),
              channel: 'web',
              context: {
                userAgent:
                  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              },
            }),
        },
      ],
    },
    {
      id: 'one-signal-track-purchase',
      description: 'A track with numeric purchase fields stores the event tag and the purchase',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver track',
          expectedRequests: stored(({ properties }) => {
            const purchase = properties?.purchases?.[0];
            return (
              properties?.tags?.['Order Completed'] === true &&
              purchase?.sku === '101' &&
              purchase.count === 2 &&
              Number(purchase.amount) === 19.99
            );
          }),
          seed: (ctx) => ({
            type: 'track',
            userId: ctx.identity('user'),
            event: 'Order Completed',
            timestamp: ctx.now(),
            properties: { products: [{ sku: 101, iso: 'USD', quantity: '2', amount: 19.99 }] },
          }),
        },
      ],
    },
    {
      id: 'one-signal-unknown-app-rejected',
      description: 'OneSignal rejects events for an app that does not exist',
      configOverride: (base) => ({ ...base, appId: '00000000-0000-4000-8000-000000000000' }),
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver identify',
          expectedFailure: {},
          seed: (ctx) => identify(ctx, { traits: { plan: 'pro' } }),
        },
      ],
    },
  ],
} satisfies LiveSpec;

export default live;
