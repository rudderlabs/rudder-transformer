import { createHash } from 'crypto';
import { processDestinationIntegration } from '../../../services/destination/destinationIntegration/processDestinationIntegration';
import type {
  RouterTransformationRequestData,
  RouterTransformationResponse,
} from '../../../types/destinationTransformation';
import type { Destination } from '../../../types';
import { MAX_BATCH_SIZE } from './config';
import { Integration } from './routerTransform';
import type { TopsortEventType } from './types';

const destination: Destination = {
  ID: 'topsort-dest-1',
  Config: {
    apiKey: 'dummyApiKey',
    topsortEvents: [
      { from: 'Product Clicked', to: 'clicks' },
      { from: 'Product Viewed', to: 'impressions' },
      { from: 'Order Completed', to: 'purchases' },
      { from: 'Checkout Started', to: 'impressions' },
      { from: 'Promotion Viewed', to: 'impressions' },
      { from: 'Promotion Clicked', to: 'clicks' },
    ],
  },
  DestinationDefinition: { ID: 'destDef-1', Name: 'TOPSORT', DisplayName: 'Topsort', Config: {} },
  Name: 'topsort',
  Enabled: true,
  WorkspaceID: 'ws-1',
  Transformations: [],
};

const makeInput = (
  jobId: number,
  event: string,
  properties: Record<string, unknown> = {},
): RouterTransformationRequestData => ({
  message: {
    type: 'track',
    event,
    anonymousId: 'anon-1',
    messageId: `msg-${jobId}`,
    timestamp: '2024-11-05T15:19:08+00:00',
    properties: { product_id: 'p-1', price: 10, resolvedBidId: 'bid-1', ...properties },
  },
  metadata: {
    jobId,
    workspaceId: 'ws-1',
    destinationId: 'topsort-dest-1',
    sourceId: 'src-1',
    sourceType: 'web',
    sourceCategory: 'cloud',
    destinationType: 'TOPSORT',
    messageId: `msg-${jobId}`,
  },
  destination,
});

const productsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ product_id: `p-${i}` }));

const run = (inputs: RouterTransformationRequestData[]): Promise<RouterTransformationResponse[]> =>
  processDestinationIntegration(inputs, Integration, {});

// A response's `batchedRequest` is a single request, or an array of them when
// `combineBatchRequestsWithSameJobIds` folds several chunks back into one response —
// which happens whenever a chunk boundary falls inside one job's fanned-out products.
const requestBodies = (results: RouterTransformationResponse[]): Record<string, unknown>[] =>
  results
    .flatMap(({ batchedRequest }) => (batchedRequest ? [batchedRequest].flat() : []))
    .map(({ body }) => body?.JSON ?? {});

const countOf = (body: Record<string, unknown>, eventType: TopsortEventType): number => {
  const events = body[eventType];
  return Array.isArray(events) ? events.length : 0;
};

const failedJobIds = (results: RouterTransformationResponse[]) =>
  results.filter(({ batched }) => !batched).flatMap(({ metadata }) => metadata.map((m) => m.jobId));

describe('Topsort batching', () => {
  it('starts a new request when an event array reaches the API cap', async () => {
    const inputs = Array.from({ length: MAX_BATCH_SIZE + 20 }, (_, i) =>
      makeInput(i, 'Product Clicked'),
    );

    const bodies = requestBodies(await run(inputs));

    expect(bodies.map((body) => countOf(body, 'clicks'))).toEqual([MAX_BATCH_SIZE, 20]);
  });

  it('sends clicks, impressions and purchases together in one request', async () => {
    const inputs = [
      makeInput(1, 'Product Clicked'),
      makeInput(2, 'Product Viewed'),
      makeInput(3, 'Order Completed'),
    ];

    const bodies = requestBodies(await run(inputs));

    expect(bodies).toEqual([
      {
        clicks: [expect.objectContaining({ id: 'msg-1' })],
        impressions: [expect.objectContaining({ id: 'msg-2' })],
        purchases: [expect.objectContaining({ id: 'msg-3' })],
      },
    ]);
  });

  it('caps each event array independently, so other types keep filling the request', async () => {
    // 60 clicks then 10 purchases: the first request fills with 50 clicks, and the rest of the
    // clicks ride with the purchases in the second.
    const inputs = [
      ...Array.from({ length: 60 }, (_, i) => makeInput(i, 'Product Clicked')),
      ...Array.from({ length: 10 }, (_, i) => makeInput(60 + i, 'Order Completed')),
    ];

    const bodies = requestBodies(await run(inputs));

    expect(bodies.map((body) => [countOf(body, 'clicks'), countOf(body, 'purchases')])).toEqual([
      [MAX_BATCH_SIZE, 0],
      [10, 10],
    ]);
  });

  it('counts fanned-out products against the cap, not input events', async () => {
    // 6 events x 10 products = 60 impressions, which must not ride in one request.
    const inputs = Array.from({ length: 6 }, (_, i) =>
      makeInput(i, 'Checkout Started', { products: productsOf(10) }),
    );

    const bodies = requestBodies(await run(inputs));

    expect(bodies.map((body) => countOf(body, 'impressions'))).toEqual([MAX_BATCH_SIZE, 10]);
  });

  it('accounts for every job once when the cap falls inside one job', async () => {
    // 7 events x 8 products = 56 impressions. The 50th lands mid-way through job 6, so that
    // job's events straddle two requests, which the framework folds into one response.
    const inputs = Array.from({ length: 7 }, (_, i) =>
      makeInput(i, 'Checkout Started', { products: productsOf(8) }),
    );

    const results = await run(inputs);

    expect(requestBodies(results).map((body) => countOf(body, 'impressions'))).toEqual([
      MAX_BATCH_SIZE,
      6,
    ]);
    expect(results.flatMap(({ metadata }) => metadata.map((m) => m.jobId)).sort()).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
  });

  it('gives fanned-out events distinct ids that are stable across runs', async () => {
    const inputs = [makeInput(1, 'Checkout Started', { products: productsOf(3) })];
    const expected = [
      {
        impressions: [
          expect.objectContaining({ id: 'msg-1-0' }),
          expect.objectContaining({ id: 'msg-1-1' }),
          expect.objectContaining({ id: 'msg-1-2' }),
        ],
      },
    ];

    // Retry idempotency: the same input must produce the same ids.
    expect(requestBodies(await run(inputs))).toEqual(expected);
    expect(requestBodies(await run(inputs))).toEqual(expected);
  });
});

describe('Topsort event id platform prefix', () => {
  const withContext = (
    input: RouterTransformationRequestData,
    fields: Record<string, unknown>,
  ): RouterTransformationRequestData => ({ ...input, message: { ...input.message, ...fields } });

  it.each([
    { name: 'web', fields: { channel: 'web' }, id: 'web-msg-1' },
    {
      name: 'iOS',
      fields: { channel: 'mobile', context: { os: { name: 'iOS' } } },
      id: 'ios-msg-1',
    },
    {
      name: 'Android',
      fields: { channel: 'mobile', context: { os: { name: 'Android' } } },
      id: 'android-msg-1',
    },
    {
      name: 'iPadOS',
      fields: { channel: 'mobile', context: { os: { name: 'iPadOS' } } },
      id: 'ios-msg-1',
    },
    {
      name: 'KaiOS, which is not iOS',
      fields: { channel: 'mobile', context: { os: { name: 'KaiOS' } } },
      id: 'msg-1',
    },
    { name: 'mobile without an OS name', fields: { channel: 'mobile' }, id: 'msg-1' },
    { name: 'a server-side event', fields: { channel: 'server' }, id: 'msg-1' },
  ])('builds the id for $name', async ({ fields, id }) => {
    const results = await run([withContext(makeInput(1, 'Product Clicked'), fields)]);

    expect(requestBodies(results)).toEqual([{ clicks: [expect.objectContaining({ id })] }]);
  });

  it('keeps the prefix on fanned-out and purchase ids', async () => {
    const mobile = { channel: 'mobile', context: { os: { name: 'Android' } } };
    const results = await run([
      withContext(makeInput(1, 'Checkout Started', { products: productsOf(2) }), mobile),
      withContext(makeInput(2, 'Order Completed', { price: 1, quantity: 1 }), mobile),
    ]);

    expect(requestBodies(results)).toEqual([
      {
        impressions: [
          expect.objectContaining({ id: 'android-msg-1-0' }),
          expect.objectContaining({ id: 'android-msg-1-1' }),
        ],
        purchases: [expect.objectContaining({ id: 'android-msg-2' })],
      },
    ]);
  });
});

describe('Topsort opaqueUserId', () => {
  const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

  const withIds = (ids: Record<string, unknown>): RouterTransformationRequestData => {
    const input = makeInput(1, 'Product Clicked');
    return { ...input, message: { ...input.message, anonymousId: undefined, ...ids } };
  };

  it.each([
    {
      name: 'the anonymousId when both IDs are present',
      ids: { anonymousId: 'anon-1', userId: 'user-1' },
      opaqueUserId: 'anon-1',
    },
    {
      name: 'a hash of the userId without an anonymousId',
      ids: { userId: 'user-1' },
      opaqueUserId: sha256('user-1'),
    },
    {
      name: 'a hash of the userId when the anonymousId is empty',
      ids: { anonymousId: '', userId: 'user-1' },
      opaqueUserId: sha256('user-1'),
    },
    {
      name: 'a UTF-8 hash of a userId outside Latin-1',
      ids: { userId: 'user-Ł' },
      opaqueUserId: sha256('user-Ł'),
    },
  ])('sends $name', async ({ ids, opaqueUserId }) => {
    const results = await run([withIds(ids)]);

    expect(requestBodies(results)).toEqual([
      { clicks: [expect.objectContaining({ opaqueUserId })] },
    ]);
  });
});

describe('Topsort placement', () => {
  const withPath = (input: RouterTransformationRequestData): RouterTransformationRequestData => ({
    ...input,
    message: { ...input.message, context: { page: { path: '/category/123' } } },
  });

  it('sends the placement when the page path is known', async () => {
    const results = await run([
      withPath(makeInput(1, 'Product Clicked', { position: 1 })),
      withPath(makeInput(2, 'Checkout Started', { products: productsOf(2) })),
    ]);

    expect(requestBodies(results)).toEqual([
      {
        clicks: [
          expect.objectContaining({
            placement: { path: '/category/123', position: 1, productId: 'p-1' },
          }),
        ],
        impressions: [
          expect.objectContaining({ placement: { path: '/category/123', productId: 'p-0' } }),
          expect.objectContaining({ placement: { path: '/category/123', productId: 'p-1' } }),
        ],
      },
    ]);
  });

  // Topsort rejects a placement without a path, so the event is sent without the placement.
  it.each([
    { name: 'a single-product click', input: makeInput(1, 'Product Clicked', { position: 1 }) },
    {
      name: 'fanned-out impressions',
      input: makeInput(1, 'Checkout Started', { products: productsOf(2), query: 'kale' }),
    },
  ])('omits the placement on $name without a page path', async ({ input }) => {
    const results = await run([input]);
    const events = requestBodies(results).flatMap((body) => Object.values(body).flat());

    expect(events).not.toHaveLength(0);
    events.forEach((event) => expect(event).not.toHaveProperty('placement'));
    expect(failedJobIds(results)).toEqual([]);
  });

  // Topsort types position, page and pageSize as integers.
  it.each([
    {
      name: 'casts numeric strings to integers',
      properties: { position: '3', pageNumber: '2', pageSize: '20' },
      expected: { position: 3, page: 2, pageSize: 20 },
    },
    {
      name: 'leaves out a non-numeric position',
      properties: { position: 'home_banner_top' },
      expected: {},
    },
  ])('$name', async ({ properties, expected }) => {
    const results = await run([withPath(makeInput(1, 'Product Clicked', properties))]);

    expect(requestBodies(results)).toEqual([
      {
        clicks: [
          expect.objectContaining({
            placement: { path: '/category/123', productId: 'p-1', ...expected },
          }),
        ],
      },
    ]);
  });
});

describe('Topsort banner promotions', () => {
  // RudderStack's Promotion events carry no product, and their position is a slot name.
  it.each([
    { event: 'Promotion Viewed', type: 'impressions' },
    { event: 'Promotion Clicked', type: 'clicks' },
  ])('sends $event as $type with its resolvedBidId', async ({ event, type }) => {
    const input = makeInput(1, event, {
      product_id: undefined,
      price: undefined,
      resolvedBidId: 'bid-banner',
      promotion_id: 'promo-1',
      creative: 'hero',
      position: 'home_banner_top',
    });
    const results = await run([
      { ...input, message: { ...input.message, context: { page: { path: '/home' } } } },
    ]);

    expect(requestBodies(results)).toEqual([
      {
        [type]: [
          {
            id: 'msg-1',
            occurredAt: '2024-11-05T15:19:08+00:00',
            opaqueUserId: 'anon-1',
            resolvedBidId: 'bid-banner',
            placement: { path: '/home' },
          },
        ],
      },
    ]);
  });
});

describe('Topsort validation', () => {
  const failureCases: { name: string; input: RouterTransformationRequestData }[] = [
    { name: 'an unmapped event', input: makeInput(2, 'Totally Unmapped Event') },
    {
      name: 'a non-track event',
      input: { ...makeInput(2, 'Product Clicked'), message: { type: 'identify', messageId: 'm' } },
    },
    {
      name: 'a missing messageId',
      input: {
        ...makeInput(2, 'Product Clicked'),
        message: { type: 'track', event: 'Product Clicked', properties: {} },
      },
    },
  ];

  it.each(failureCases)('fails only the offending job for $name', async ({ input }) => {
    const results = await run([makeInput(1, 'Product Clicked'), input]);

    expect(requestBodies(results)).toEqual([
      { clicks: [expect.objectContaining({ id: 'msg-1' })] },
    ]);
    expect(failedJobIds(results)).toEqual([2]);
  });

  // Each of these is a request Topsort rejects with a 400, so it fails before being sent.
  const rejectedByTopsortCases = [
    {
      name: 'an event with neither anonymousId nor userId',
      input: {
        ...makeInput(2, 'Product Clicked'),
        message: { ...makeInput(2, 'Product Clicked').message, anonymousId: undefined },
      },
      error: 'Missing required value from ["anonymousId","userId"]',
    },
    {
      name: 'a click with neither resolvedBidId nor entity',
      input: makeInput(2, 'Product Clicked', { resolvedBidId: undefined }),
      error: 'Impressions and clicks need properties.resolvedBidId',
    },
    {
      name: 'fanned-out impressions with neither resolvedBidId nor entity',
      input: makeInput(2, 'Checkout Started', {
        resolvedBidId: undefined,
        products: productsOf(3),
      }),
      error: 'Impressions and clicks need properties.resolvedBidId',
    },
    {
      name: 'a purchase with no priced line',
      input: makeInput(2, 'Order Completed', {
        products: [{ product_id: 'unpriced' }, { product_id: 'nan', price: 'abc' }],
      }),
      error: 'No purchase item has a numeric price',
    },
    {
      name: 'a purchase whose only lines are unpriced or zero-priced',
      input: makeInput(2, 'Order Completed', {
        products: [{ product_id: 'unpriced' }, { product_id: 'free', price: 0 }],
      }),
      error: 'No purchase item has a numeric price',
    },
  ];

  it.each(rejectedByTopsortCases)('fails $name with a 400', async ({ input, error }) => {
    const results = await run([makeInput(1, 'Product Clicked'), input]);

    expect(requestBodies(results)).toEqual([
      { clicks: [expect.objectContaining({ id: 'msg-1' })] },
    ]);
    expect(results.filter(({ batched }) => !batched)).toEqual([
      expect.objectContaining({
        metadata: [expect.objectContaining({ jobId: 2 })],
        statusCode: 400,
        error: expect.stringContaining(error),
      }),
    ]);
  });

  it('sends an organic click that carries an entity', async () => {
    const entity = { type: 'product', id: 'p-1' };
    const results = await run([
      makeInput(1, 'Product Clicked', { resolvedBidId: undefined, entity }),
    ]);

    expect(requestBodies(results)).toEqual([{ clicks: [expect.objectContaining({ entity })] }]);
    expect(failedJobIds(results)).toEqual([]);
  });

  it('emits no request when every event fails', async () => {
    const results = await run([makeInput(1, 'Unmapped A'), makeInput(2, 'Unmapped B')]);

    expect(requestBodies(results)).toEqual([]);
    expect(failedJobIds(results)).toEqual([1, 2]);
  });
});

describe('Topsort zero-price and unpriced purchase lines', () => {
  it('drops only the zero-priced and unpriced lines of a purchase', async () => {
    const products = [
      { product_id: 'paid', price: 10, quantity: '2' },
      { product_id: 'free', price: 0, quantity: 1 },
      { product_id: 'free-string', price: '0', quantity: 1 },
      { product_id: 'unpriced', quantity: 1 },
      { product_id: 'non-numeric', price: 'abc', quantity: 1 },
    ];
    const results = await run([makeInput(1, 'Order Completed', { products })]);

    expect(requestBodies(results)).toEqual([
      {
        purchases: [
          expect.objectContaining({
            items: [{ productId: 'paid', unitPrice: 10, quantity: 2 }],
          }),
        ],
      },
    ]);
  });

  it('skips a purchase whose every line is zero-priced, without failing the batch', async () => {
    const results = await run([
      makeInput(1, 'Product Clicked'),
      makeInput(2, 'Order Completed', { products: [{ product_id: 'free', price: 0 }] }),
    ]);

    expect(requestBodies(results)).toEqual([
      { clicks: [expect.objectContaining({ id: 'msg-1' })] },
    ]);
    expect(results.filter(({ batched }) => !batched)).toEqual([
      expect.objectContaining({
        metadata: [expect.objectContaining({ jobId: 2 })],
        statusCode: 298,
        error: 'Every purchase item has a zero unit price. Skipping event.',
      }),
    ]);
  });
});
