const fs = require('fs');
const path = require('path');
const version = 'v0';
const { RedisError } = require('@rudderstack/integrations-lib');
const { RedisDB } = require('./redisConnector');
jest.mock('ioredis', () => require('../../../test/__mocks__/redis'));

process.env.USE_REDIS_DB = 'true';

const timeoutPromise = () =>
  new Promise((resolve, _) => {
    setTimeout(() => resolve(), 100);
  });

// mock a specific function from the module
jest.mock('../../v0/util/index', () => {
  const originalModule = jest.requireActual('../../v0/util/index');
  return {
    ...originalModule,
    generateUUID: jest.fn(() => 'generated_uuid'),
  };
});

describe('checkRedisConnectionReadyState', () => {
  RedisDB.init();
  it('should resolve if client connects after initial connection error', async () => {
    RedisDB.client.end(3);
    await Promise.race([RedisDB.checkRedisConnectionReadyState(), timeoutPromise()]);
    expect(RedisDB.client.status).toBe('ready');
  });
  it('should resolve if client is already connected', async () => {
    await RedisDB.checkRedisConnectionReadyState();
    expect(RedisDB.client.status).toBe('ready');
  });
});
describe('checkAndConnectConnection', () => {
  it('Status is end', async () => {
    RedisDB.client.end(11);
    await Promise.race([RedisDB.checkAndConnectConnection(), timeoutPromise()]);
    expect(RedisDB.client.status).toBe('ready');
  });
  it('should resolve if client is already connected', async () => {
    await RedisDB.checkAndConnectConnection();
    expect(RedisDB.client.status).toBe('ready');
  });
});

describe(`Redis Class Get Tests`, () => {
  const testDataFile = fs.readFileSync(path.resolve(__dirname, `./testData/redisConnector.json`));
  const data = JSON.parse(testDataFile);
  data.forEach((dataPoint, index) => {
    it(`${index}. Redis Get- ${dataPoint.description}`, async () => {
      try {
        const output = await RedisDB.getVal(dataPoint.input.value, false);
        expect(output).toEqual(dataPoint.output);
      } catch (error) {
        expect(error.message).toEqual(dataPoint.output.error);
      }
    });
  });
  it(`Redis Get- Nothing Found in redis - return null`, async () => {
    const dataPoint = {
      input: {
        value: 'not_in_redis',
      },
      output: {
        value: null,
      },
    };
    const output = await RedisDB.getVal(dataPoint.input.value, 'key1');
    expect(output).toEqual(dataPoint.output.value);
  });
});

describe(`Redis Class Set Test`, () => {
  it(`Redis Set Fail Case Test`, async () => {
    try {
      await RedisDB.setVal('error', 'test');
    } catch (error) {
      expect(error.message).toEqual('Error setting value in Redis due Error: Connection is Closed');
    }
  });
  it(`Redis Set Fail Case Test`, async () => {
    const result = 'OK';
    await RedisDB.setVal('Key', 'test');
    expect(result).toEqual('OK');
  });
});
describe(`Redis Disconnect`, () => {
  it(`Redis Disconnect Test`, async () => {
    const result = 'OK';
    await RedisDB.disconnect();
    expect(result).toEqual('OK');
  });
});

describe('reconnectOnError', () => {
  const cases = [
    {
      name: 'READONLY reply',
      message: "READONLY You can't write against a read only replica.",
      expected: 1,
    },
    {
      name: 'EXECABORT reply',
      message: 'EXECABORT Transaction discarded because of previous errors.',
      expected: false,
    },
    { name: 'unrelated error', message: 'ERR wrong number of arguments', expected: false },
  ];

  it.each(cases)('should return $expected for $name', ({ message, expected }) => {
    RedisDB.init();
    expect(RedisDB.client.reconnectOnError(new Error(message))).toBe(expected);
  });
});

describe('setVal retry on failover', () => {
  const MockRedis = require('../../../test/__mocks__/redis');
  const execAbort = () => new Error('EXECABORT Transaction discarded because of previous errors.');
  const readOnly = () => new Error("READONLY You can't write against a read only replica.");

  beforeEach(() => {
    MockRedis.resetExecState();
    RedisDB.client.status = 'ready';
  });

  const recoveredCases = [
    { name: 'EXECABORT', errors: [execAbort()] },
    { name: 'READONLY', errors: [readOnly()] },
  ];

  it.each(recoveredCases)(
    'should retry the transaction once after $name and keep the TTL',
    async ({ errors }) => {
      MockRedis.execErrors.push(...errors);
      await RedisDB.setVal('pixel:anon', ['userId', 'user'], 86400, { retryOnFailover: true });
      expect(MockRedis.execCalls).toBe(2);
      expect(MockRedis.expireCalls).toEqual([
        { key: 'pixel:anon', expiryTime: 86400 },
        { key: 'pixel:anon', expiryTime: 86400 },
      ]);
    },
  );

  const failedCases = [
    {
      name: 'second failover error, with no third attempt',
      errors: [execAbort(), execAbort()],
      options: { retryOnFailover: true },
      expectedExecCalls: 2,
      expectedError:
        'Error setting value in Redis due Error: EXECABORT Transaction discarded because of previous errors.',
    },
    {
      name: 'unrelated error, without retrying',
      errors: [new Error('ERR wrong number of arguments')],
      options: { retryOnFailover: true },
      expectedExecCalls: 1,
      expectedError: 'Error setting value in Redis due Error: ERR wrong number of arguments',
    },
    {
      name: 'failover error when retryOnFailover is not set',
      errors: [execAbort()],
      options: undefined,
      expectedExecCalls: 1,
      expectedError:
        'Error setting value in Redis due Error: EXECABORT Transaction discarded because of previous errors.',
    },
  ];

  it.each(failedCases)(
    'should throw RedisError on $name',
    async ({ errors, options, expectedExecCalls, expectedError }) => {
      MockRedis.execErrors.push(...errors);
      await expect(
        RedisDB.setVal('pixel:anon', ['userId', 'user'], 86400, options),
      ).rejects.toThrow(new RedisError(expectedError));
      expect(MockRedis.execCalls).toBe(expectedExecCalls);
    },
  );
});
