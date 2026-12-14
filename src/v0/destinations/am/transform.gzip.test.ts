const { processRouterDest } = require('./transform');

const destination = {
  ID: '2HMA5LQopuVYs8sCJEvXYYim38M',
  Name: 'Amplitude',
  DestinationDefinition: { Name: 'AM' },
  Config: {
    apiKey: 'test-api-key',
    residencyServer: 'standard',
  },
  Enabled: true,
};

describe('AM router delivery gzip', () => {
  const workspaceId = 'am-gzip-workspace';
  const input = (jobId: number, message: Record<string, unknown>) => ({
    message: {
      userId: 'am-user-12345',
      anonymousId: 'am-device-12345',
      timestamp: '2026-09-02T17:51:13.000Z',
      ...message,
    },
    destination,
    metadata: { jobId, userId: 'am-user-12345', workspaceId },
  });
  const track = (jobId: number) => input(jobId, { type: 'track', event: `Test ${jobId}` });
  const group = () =>
    input(1, {
      type: 'group',
      traits: { email: 'company', age: 'acme' },
      integrations: { Amplitude: { groups: { group_type: 'company', group_value: 'acme' } } },
    });
  const alias = () => input(1, { type: 'alias', previousId: 'old-user-12345' });
  const run = (events: ReturnType<typeof input>[]) => processRouterDest(events, {});
  const requestsOf = (responses: any[]) =>
    responses.flatMap(({ batchedRequest }: any) =>
      Array.isArray(batchedRequest) ? batchedRequest : [batchedRequest],
    );

  const endpointCases = [
    { endpoint: '2/httpapi', events: [track(1)], format: 'JSON' },
    { endpoint: 'batch', events: [track(1), track(2)], format: 'JSON' },
    { endpoint: 'groupidentify', events: [group()], format: 'FORM' },
    { endpoint: 'usermap', events: [alias()], format: 'FORM' },
  ];

  it.each(endpointCases)('sends $endpoint as GZIP', async ({ endpoint, events, format }) => {
    const responses = await run(structuredClone(events));
    const request = requestsOf(responses).find(
      ({ endpointPath }: any) => endpointPath === endpoint,
    );
    const { payload } = request.body.GZIP;

    expect(request.body[format]).toEqual({});
    expect(
      Object.entries(request.body).filter(([, value]) => Object.keys(value as object).length),
    ).toEqual([['GZIP', { payload }]]);
    if (format === 'JSON') {
      expect(JSON.parse(payload).api_key).toBe('test-api-key');
      expect(request.headers['Content-Type']).toBe('application/json');
    } else {
      const key = endpoint === 'usermap' ? 'mapping' : 'identification';
      expect(decodeURIComponent(payload)).toContain(`${key}=[{`);
      expect(payload).toContain('api_key=test-api-key');
      expect(request.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    }
    if (endpoint === 'batch') {
      expect(responses).toHaveLength(1);
      expect(responses[0].batched).toBe(true);
      expect(responses[0].metadata).toHaveLength(2);
      expect(JSON.parse(payload).events).toHaveLength(2);
    }
  });

  it('sends both requests of a group as GZIP', async () => {
    const [first] = await run([group()]);
    expect(first.batchedRequest.map(({ endpointPath }: any) => endpointPath)).toEqual([
      '2/httpapi',
      'groupidentify',
    ]);
    first.batchedRequest.forEach(({ body }: any) => {
      expect(body.GZIP.payload).toBeDefined();
      expect(body.JSON).toEqual({});
      expect(body.FORM).toEqual({});
    });
  });
});
