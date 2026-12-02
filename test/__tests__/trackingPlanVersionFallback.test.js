jest.mock('../../src/util/fetch', () => ({ fetchWithProxy: jest.fn() }));

const { fetchWithProxy } = require('../../src/util/fetch');
const trackingPlanModule = require('../../src/util/trackingPlan');

const { getTrackingPlan, getEventSchemaWithVersion } = trackingPlanModule;
const { validate } = require('../../src/util/eventValidation');
const { RespStatusError } = require('../../src/util/utils');
const stats = require('../../src/util/stats');

const respond = (status, body = {}) => ({ status, json: async () => body });
const urlOf = (call) => call[0];

const latestPlan = (version, eventRules) => ({
  version,
  events: [{ name: 'Page Viewed', eventType: 'track', rules: eventRules }],
});

describe('tracking plan: version that does not exist', () => {
  beforeEach(() => fetchWithProxy.mockReset());

  it('fetches the requested version once when it exists', async () => {
    fetchWithProxy.mockResolvedValue(respond(200, { version: 246 }));

    const plan = await getTrackingPlan('tp-exists', 246, 'ws1');

    expect(plan).toEqual({ version: 246 });
    expect(fetchWithProxy).toHaveBeenCalledTimes(1);
    expect(urlOf(fetchWithProxy.mock.calls[0])).toMatch(/tp-exists\?version=246$/);
  });

  it('serves the latest version when the plan exists but the version does not', async () => {
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, { version: 246 }),
    );

    const plan = await getTrackingPlan('tp-missing-version', 275, 'ws1');

    expect(plan).toEqual({ version: 246 });
    expect(fetchWithProxy).toHaveBeenCalledTimes(2);
    expect(urlOf(fetchWithProxy.mock.calls[1])).toMatch(/tp-missing-version$/);
  });

  it('does not look the missing version up again for later events', async () => {
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, { version: 246 }),
    );
    await getTrackingPlan('tp-repeat', 275, 'ws1');
    fetchWithProxy.mockClear();

    const plan = await getTrackingPlan('tp-repeat', 275, 'ws1');

    expect(plan).toEqual({ version: 246 });
    expect(fetchWithProxy).not.toHaveBeenCalled();
  });

  it('still fails with 404 when the plan itself does not exist', async () => {
    fetchWithProxy.mockResolvedValue(respond(404));

    await expect(getTrackingPlan('tp-gone', 275, 'ws1')).rejects.toMatchObject({
      constructor: RespStatusError,
      statusCode: 404,
      // The original error, which names the version that was asked for.
      message: expect.stringContaining('version=275'),
    });
    // The versioned fetch and the latest fetch, so the fallback did run.
    expect(fetchWithProxy).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a server error', 503, 809],
    ['an auth failure', 401, 503],
  ])('keeps the type of %s from the latest fetch, so the batch is retried', async (_, status, want) => {
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(status),
    );

    await expect(getTrackingPlan(`tp-latest-${status}`, 275, 'ws1')).rejects.toMatchObject({
      statusCode: want,
    });
  });

  it('counts a failed latest fetch while the missing version is cached', async () => {
    let latestStatus = 200;
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(latestStatus, { version: 246 }),
    );
    await getTrackingPlan('tp-counted', 275, 'ws1');
    latestStatus = 503;
    const errors = jest.spyOn(stats, 'increment');
    // The latest plan is cached for a minute, so move the clock past that.
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 1000);

    await expect(getTrackingPlan('tp-counted', 275, 'ws1')).rejects.toMatchObject({
      statusCode: 809,
    });

    expect(errors).toHaveBeenCalledWith('get_tracking_plan_error');
    clock.mockRestore();
    errors.mockRestore();
  });

  it('keeps the missing-version cache apart per workspace', async () => {
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, { version: 246 }),
    );
    await getTrackingPlan('tp-shared', 275, 'ws-a');
    fetchWithProxy.mockClear();

    await getTrackingPlan('tp-shared', 275, 'ws-b');

    expect(fetchWithProxy).toHaveBeenCalledTimes(2);
  });

  it('does not fall back on a server error, which must be retried', async () => {
    fetchWithProxy.mockResolvedValue(respond(500));

    await expect(getTrackingPlan('tp-down', 275, 'ws1')).rejects.toMatchObject({ statusCode: 809 });
    expect(fetchWithProxy).toHaveBeenCalledTimes(1);
  });
});

describe('event schema: version that does not exist', () => {
  beforeEach(() => fetchWithProxy.mockReset());

  it('returns the rules with the version they came from', async () => {
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275')
        ? respond(404)
        : respond(200, latestPlan(246, { type: 'object' })),
    );

    const got = await getEventSchemaWithVersion('tp-schema', 275, 'track', 'Page Viewed', 'ws1');

    expect(got).toEqual({ eventSchema: { type: 'object' }, version: 246 });
  });
});

describe('event validation: version that does not exist', () => {
  beforeEach(() => fetchWithProxy.mockReset());

  const eventFor = (trackingPlanVersion, trackingPlanId = 'tp-validate') => ({
    metadata: {
      trackingPlanId,
      trackingPlanVersion,
      workspaceId: 'ws1',
      sourceTpConfig: { track: {} },
    },
    message: { type: 'track', event: 'Page Viewed', properties: {} },
  });

  it('validates against the latest version instead of failing', async () => {
    const required = {
      type: 'object',
      $schema: 'http://json-schema.org/draft-07/schema#',
      required: ['properties'],
      properties: {
        properties: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } },
      },
    };
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, latestPlan(246, required)),
    );

    const errors = await validate(eventFor(275));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ type: 'Required-Missing', property: 'url' });
  });

  it('takes the rules and their version from one plan fetch', async () => {
    const rules = {
      type: 'object',
      $schema: 'http://json-schema.org/draft-07/schema#',
      required: ['properties'],
      properties: {
        properties: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } },
      },
    };
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, latestPlan(246, rules)),
    );
    // A second read of the plan could land after the latest plan moved on, and key the compiled
    // rules under a version that did not supply them.
    const planReads = jest.spyOn(trackingPlanModule, 'getTrackingPlan');
    const schemaReads = jest.spyOn(trackingPlanModule, 'getEventSchemaWithVersion');

    await validate(eventFor(275, 'tp-one-read'));

    expect(schemaReads).toHaveBeenCalledTimes(1);
    expect(planReads).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('compiles again when the latest version changes', async () => {
    const rules = (key) => ({
      type: 'object',
      $schema: 'http://json-schema.org/draft-07/schema#',
      required: ['properties'],
      properties: {
        properties: { type: 'object', required: [key], properties: { [key]: { type: 'string' } } },
      },
    });
    let served = latestPlan(246, rules('url'));
    fetchWithProxy.mockImplementation(async (url) =>
      url.endsWith('?version=275') ? respond(404) : respond(200, served),
    );
    const first = await validate(eventFor(275));
    served = latestPlan(247, rules('title'));
    // The latest plan is cached for a minute, so move the clock past that.
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 1000);
    const second = await validate(eventFor(275));
    clock.mockRestore();

    expect(first[0].property).toBe('url');
    expect(second[0].property).toBe('title');
  });
});
