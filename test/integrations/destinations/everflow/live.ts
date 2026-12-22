import axios from 'axios';
import { Agent } from 'https';
import { requiredResourceId } from '../../live/requiredFields';
import type { LiveSpec, RunContext } from '../../live/types';

const DEST = 'everflow';
const CLICK_RESOURCE = 'everflow-click';
const ADVERTISER_RESOURCE = 'everflow-advertiser';
// No advertiser on the test network has this ID; Everflow checks a click postback's aid against the click.
const MISMATCHED_ADVERTISER_ID = '987654321';
// Everflow refuses a postback with an empty 204; assert that status, not just any failure. The
// endpoint is the request path: the live postback URL is the tracking domain root.
const EVERFLOW_REJECTED = [{ endpoint: '/', accepts: (status: number) => status === 204 }];
// keepAlive:false so the click socket doesn't linger as an open handle.
const agent = new Agent({ keepAlive: false });

const offerParams = (ctx: RunContext) => ({
  oid: requiredResourceId(ctx.liveSecret, DEST, 'offerId', 'the test offer id (oid)'),
  affid: requiredResourceId(
    ctx.liveSecret,
    DEST,
    'affiliateId',
    'a partner id (affid) with access to the offer',
  ),
});

// A stored transaction_id stops converting once its click ages past the offer's attribution
// window, so mint a fresh click every run via the tracking domain's JS SDK click endpoint.
const mintClick = async (ctx: RunContext): Promise<void> => {
  const { origin } = new URL(String(ctx.liveSecret.config.postbackUrl));
  const { data } = await axios.get<{ transaction_id?: string; aid?: number | string }>(
    `${origin}/sdk/click`,
    {
      params: { ...offerParams(ctx), async: 'json' },
      httpsAgent: agent,
    },
  );
  if (!data.transaction_id) {
    throw new Error(
      'Everflow returned no transaction_id - check resourceIds.offerId/affiliateId in LIVE_SECRET_EVERFLOW',
    );
  }
  ctx.register({ type: CLICK_RESOURCE, id: data.transaction_id });
  if (data.aid !== undefined) {
    ctx.register({ type: ADVERTISER_RESOURCE, id: String(data.aid) });
  }
};

// The click response names the offer's advertiser, so the secret needs no advertiser ID.
const advertiserId = (ctx: RunContext): string => {
  const advertiser = ctx.resources.find((resource) => resource.type === ADVERTISER_RESOURCE);
  if (!advertiser) {
    throw new Error('Everflow click response had no aid - run the "mint click" action first');
  }
  return advertiser.id;
};

const transactionId = (ctx: RunContext): string => {
  const click = ctx.resources.find((resource) => resource.type === CLICK_RESOURCE);
  if (!click) {
    throw new Error('no Everflow click minted - run the "mint click" action first');
  }
  return click.id;
};

const trackEvent = (ctx: RunContext, properties: Record<string, unknown>, suffix: string) => ({
  type: 'track',
  messageId: `${ctx.runId}-${suffix}`,
  timestamp: ctx.now(),
  integrations: { All: true },
  properties,
});

export const live = {
  enabled: true,
  authType: 'apiKey',
  resolveConfig: (secret) => ({ ...secret.config }),
  scenarios: [
    {
      id: 'everflow-track-conversion',
      description: 'A track event delivers one Everflow Advertiser S2S conversion',
      steps: [
        { stepType: 'action', name: 'mint click', run: mintClick },
        {
          stepType: 'pipeline',
          name: 'deliver conversion',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          // A postback landing before Everflow has recorded the just-minted click gets a 204 and
          // records nothing, so retrying is safe; seen in CI where the round trip is ~200ms.
          retries: 2,
          seed: (ctx) => trackEvent(ctx, { transactionId: transactionId(ctx) }, 'conversion'),
        },
      ],
    },
    {
      id: 'everflow-random-transaction-rejected',
      description: 'A random transaction ID exercises Everflow HTTP 204 rejection handling',
      steps: [
        {
          stepType: 'pipeline',
          name: 'reject random transaction ID',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          expectedFailure: { items: [0] },
          expectedRequests: EVERFLOW_REJECTED,
          seed: (ctx) =>
            trackEvent(
              ctx,
              { transactionId: ctx.identity('random-transaction') },
              'random-transaction',
            ),
        },
      ],
    },
    {
      id: 'everflow-clickless-conversion',
      description: 'A track event without a transaction ID converts via offer and partner IDs',
      steps: [
        {
          stepType: 'pipeline',
          name: 'deliver clickless conversion',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          seed: (ctx) =>
            trackEvent(
              ctx,
              { ...offerParams(ctx), order_id: ctx.identity('clickless-order') },
              'clickless',
            ),
        },
      ],
    },
    {
      id: 'everflow-no-attribution-rejected',
      description:
        'Everflow rejects (204) a postback with no click, offer/partner or coupon attribution',
      steps: [
        {
          stepType: 'pipeline',
          name: 'reject unattributed conversion',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          expectedFailure: { items: [0] },
          expectedRequests: EVERFLOW_REJECTED,
          seed: (ctx) => ({
            ...trackEvent(
              ctx,
              { order_id: ctx.identity('unattributed-order'), revenue: 10, currency: 'EUR' },
              'unattributed',
            ),
            userId: ctx.identity('unattributed-user'),
          }),
        },
      ],
    },
    {
      id: 'everflow-clickless-with-advertiser-id',
      description: 'A clickless postback carrying the offer advertiser ID (aid) converts',
      steps: [
        // Minting a click is only how the test learns the offer's advertiser ID; the postback
        // itself is clickless.
        { stepType: 'action', name: 'mint click', run: mintClick },
        {
          stepType: 'pipeline',
          name: 'deliver clickless conversion with aid',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          seed: (ctx) =>
            trackEvent(
              ctx,
              {
                ...offerParams(ctx),
                aid: advertiserId(ctx),
                order_id: ctx.identity('clickless-aid-order'),
              },
              'clickless-aid',
            ),
        },
      ],
    },
    {
      id: 'everflow-click-drops-mismatched-advertiser-id',
      description:
        "A click postback converts even when the event's aid isn't the click's advertiser, " +
        'because aid is left off click postbacks without a coupon (Everflow rejects a mismatched one)',
      steps: [
        { stepType: 'action', name: 'mint click', run: mintClick },
        {
          stepType: 'pipeline',
          name: 'deliver click conversion with a mismatched event aid',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          retries: 2,
          seed: (ctx) =>
            trackEvent(
              ctx,
              { transactionId: transactionId(ctx), aid: MISMATCHED_ADVERTISER_ID },
              'click-bad-aid',
            ),
        },
      ],
    },
    {
      id: 'everflow-event-name-as-advertiser-event-id',
      description:
        'Everflow rejects (204) an event name sent as adv_event_id, even with a valid click',
      steps: [
        { stepType: 'action', name: 'mint click', run: mintClick },
        {
          stepType: 'pipeline',
          name: 'reject named adv_event_id',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          expectedFailure: { items: [0] },
          expectedRequests: EVERFLOW_REJECTED,
          // Give Everflow time to record the fresh click, so the rejection can't be "click not
          // recorded yet"; the next step proves the click was recorded and valid.
          delayBeforeMs: 5000,
          seed: (ctx) =>
            trackEvent(
              ctx,
              { transactionId: transactionId(ctx), advEventId: 'Close Position' },
              'named-event',
            ),
        },
        {
          // A rejected postback records nothing, so the same click still converts without the
          // named event: the rejection above came from the event name.
          stepType: 'pipeline',
          name: 'deliver the same click without adv_event_id',
          expectedOutputs: 1,
          expectedProxyRequests: 1,
          retries: 2,
          seed: (ctx) =>
            trackEvent(ctx, { transactionId: transactionId(ctx) }, 'named-event-control'),
        },
      ],
    },
  ],
} satisfies LiveSpec;

export default live;
