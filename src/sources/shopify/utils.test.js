const {
  shopifyRedisKey,
  processIdentifierEvent,
  updateAnonymousIdToUserIdInRedis,
} = require('./utils');
const { RedisDB } = require('../../util/redis/redisConnector');
const stats = require('../../util/stats');

// Mock the Redis module
jest.mock('../../util/redis/redisConnector', () => ({
  RedisDB: {
    setVal: jest.fn().mockResolvedValue({ status: 'OK' }),
    getVal: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('../../util/stats', () => ({
  increment: jest.fn(),
}));

describe('Shopify Utils Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mock implementations
    RedisDB.setVal.mockResolvedValue({ status: 'OK' });
    RedisDB.getVal.mockResolvedValue(null);
  });

  const sourceId = 'shopify-source-1';

  it('constructs a source-scoped key only with both identifiers', () => {
    expect(shopifyRedisKey(sourceId, 'cart123')).toBe('shopify-source-1:pixel:cart123');
    expect(shopifyRedisKey(null, 'cart123')).toBeNull();
    expect(shopifyRedisKey(sourceId, undefined)).toBeNull();
    expect(shopifyRedisKey(sourceId, '')).toBeNull();
  });

  describe('processIdentifierEvent', () => {
    it('should process valid identifier event', async () => {
      const event = {
        event: 'rudderIdentifier',
        anonymousId: 'anon123',
        userId: 'user123',
        cartToken: 'cart123',
        action: 'stitchCartTokenToAnonId',
      };

      const result = await processIdentifierEvent(event, sourceId);
      expect(result).toEqual({
        outputToSource: {
          body: Buffer.from('OK').toString('base64'),
          contentType: 'text/plain',
        },
        statusCode: 200,
      });
      expect(RedisDB.setVal).toHaveBeenCalledWith(
        `${sourceId}:pixel:cart123`,
        ['anonymousId', 'anon123'],
        43200,
      );
    });

    it('should handle missing cart token', async () => {
      const event = {
        event: 'rudderIdentifier',
        anonymousId: 'anon123',
        userId: 'user123',
        action: 'stitchUserIdToAnonId',
      };

      const result = await processIdentifierEvent(event, sourceId);
      expect(result).toEqual({
        outputToSource: {
          body: Buffer.from('OK').toString('base64'),
          contentType: 'text/plain',
        },
        statusCode: 200,
      });
      expect(RedisDB.setVal).toHaveBeenCalledWith(
        `${sourceId}:pixel:anon123`,
        ['userId', 'user123'],
        86400,
      );
    });

    it.each(['stitchCartTokenToAnonId', 'stitchUserIdToAnonId'])(
      'does not write %s without a source ID',
      async (action) => {
        await processIdentifierEvent({
          action,
          cartToken: 'cart123',
          anonymousId: 'anon123',
          userId: 'user123',
        });
        expect(RedisDB.setVal).not.toHaveBeenCalled();
      },
    );

    it('uses separate mappings for the same cart token in different sources', async () => {
      const event = {
        action: 'stitchCartTokenToAnonId',
        cartToken: 'cart123',
        anonymousId: 'anon123',
      };
      await processIdentifierEvent(event, sourceId);
      await processIdentifierEvent(event, 'shopify-source-2');
      expect(RedisDB.setVal.mock.calls).toEqual([
        [`${sourceId}:pixel:cart123`, ['anonymousId', 'anon123'], 43200],
        ['shopify-source-2:pixel:cart123', ['anonymousId', 'anon123'], 43200],
      ]);
    });

    it('should reject when the userId mapping write fails', async () => {
      RedisDB.setVal.mockRejectedValue(new Error('Error setting value in Redis'));
      const event = {
        event: 'rudderIdentifier',
        anonymousId: 'anon123',
        userId: 'user123',
        action: 'stitchUserIdToAnonId',
      };

      await expect(processIdentifierEvent(event, sourceId)).rejects.toThrow(
        'Error setting value in Redis',
      );
    });
  });

  describe('updateAnonymousIdToUserIdInRedis', () => {
    it('should update mapping successfully', async () => {
      const anonymousId = 'anon123';
      const userId = 'user123';

      await updateAnonymousIdToUserIdInRedis(anonymousId, userId, sourceId);
      expect(RedisDB.setVal).toHaveBeenCalledWith(
        `${sourceId}:pixel:anon123`,
        ['userId', 'user123'],
        86400,
      );
      expect(stats.increment).toHaveBeenCalledWith('shopify_pixel_userid_mapping', {
        action: 'stitchUserIdToAnonId',
        operation: 'set',
      });
    });

    it('should handle missing parameters', async () => {
      await updateAnonymousIdToUserIdInRedis(null, 'user123', sourceId);
      expect(RedisDB.setVal).not.toHaveBeenCalled();

      await updateAnonymousIdToUserIdInRedis('anon123', null, sourceId);
      expect(RedisDB.setVal).not.toHaveBeenCalled();
    });

    it('does not write a mapping without a source ID', async () => {
      await updateAnonymousIdToUserIdInRedis('anon123', 'user123');
      expect(RedisDB.setVal).not.toHaveBeenCalled();
    });
  });
});
