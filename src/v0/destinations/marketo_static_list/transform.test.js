const {
  process: processEvent,
  processRouterDest,
  processMetadataForRouter,
  authCache,
} = require('./transform');

describe('transform', () => {
  describe('processMetadataForRouter', () => {
    it('should always return an array of metadata', () => {
      // Test with array metadata
      const outputWithArrayMetadata = {
        metadata: [{ userId: 'user1' }, { userId: 'user2' }],
        destination: { ID: 'dest1' },
      };
      const resultWithArray = processMetadataForRouter(outputWithArrayMetadata);
      expect(Array.isArray(resultWithArray)).toBe(true);
      expect(resultWithArray.length).toBe(2);
      expect(resultWithArray[0].destInfo).toEqual({ authKey: 'dest1' });
      expect(resultWithArray[1].destInfo).toEqual({ authKey: 'dest1' });

      // Test with non-array metadata
      const outputWithSingleMetadata = {
        metadata: { userId: 'user1' },
        destination: { ID: 'dest1' },
      };
      const resultWithSingle = processMetadataForRouter(outputWithSingleMetadata);
      expect(Array.isArray(resultWithSingle)).toBe(true);
      expect(resultWithSingle.length).toBe(1);
      expect(resultWithSingle[0].destInfo).toEqual({ authKey: 'dest1' });
    });
  });

  describe('token cache key', () => {
    const destination = {
      ID: 'dest-1',
      Config: { ID: 'dest-2', accountId: 'acct-1', staticListId: '1234' },
    };
    const audienceList = {
      message: { type: 'audiencelist', properties: { listData: { add: [{ id: 1 }] } } },
      metadata: { jobId: 1 },
      destination,
    };
    const record = {
      message: { type: 'record', action: 'insert', fields: { id: 2 } },
      metadata: { jobId: 2 },
      destination,
    };

    beforeEach(() => {
      authCache.set('dest-1', 'token-1');
      authCache.set('dest-2', 'token-2');
    });

    afterEach(() => {
      authCache.del('dest-1');
      authCache.del('dest-2');
    });

    it('ignores an ID key inside the destination config in process', async () => {
      const [request] = await processEvent(audienceList, {});
      expect(request.headers.Authorization).toBe('Bearer token-1');
    });

    it('ignores an ID key inside the destination config in processRouterDest', async () => {
      const outputs = await processRouterDest([audienceList, record], {});
      const tokens = outputs
        .flatMap(({ batchedRequest }) => batchedRequest)
        .map(({ headers }) => headers.Authorization);
      expect(tokens).toEqual(['Bearer token-1', 'Bearer token-1']);
    });
  });
});
