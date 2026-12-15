const Redis = require('ioredis');
const { RedisError } = require('@rudderstack/integrations-lib');
const stats = require('../stats');
const logger = require('../../logger');

const timeoutPromise = () =>
  new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Timeout while connecting to redis')), 1200);
  });

// After a primary failover the connection can still point at the demoted node, which rejects
// writes with READONLY; inside MULTI that surfaces from exec() as EXECABORT.
const READONLY_ERROR_PREFIX = 'READONLY';
const EXECABORT_ERROR_PREFIX = 'EXECABORT';
// Raised by ioredis, not Redis, when the connection closes mid-transaction
const CONNECTION_CLOSE_ERROR_PREFIX = 'Command aborted due to connection close';
const isFailoverWriteError = (error) =>
  [READONLY_ERROR_PREFIX, EXECABORT_ERROR_PREFIX, CONNECTION_CLOSE_ERROR_PREFIX].some((prefix) =>
    error?.message?.startsWith(prefix),
  );
const RedisDB = {
  init() {
    this.host = process.env.REDIS_HOST || 'localhost';
    this.port = parseInt(process.env.REDIS_PORT, 10) || 6379;
    this.password = process.env.REDIS_PASSWORD;
    this.userName = process.env.REDIS_USERNAME;
    this.maxRetries = parseInt(process.env.REDIS_MAX_RETRIES, 10) || 5;
    this.timeAfterRetry = parseInt(process.env.REDIS_TIME_AFTER_RETRY_IN_MS, 10) || 500;
    this.client = new Redis({
      host: this.host,
      port: this.port,
      password: this.password,
      username: this.userName,
      enableReadyCheck: true,
      retryStrategy: (times) => {
        if (times <= this.maxRetries) {
          return (1 + times) * this.timeAfterRetry; // reconnect after
        }
        stats.increment('redis_error', {
          operation: 'redis_down',
        });
        logger.error(`Redis is down at ${this.host}:${this.port}`);
        return false; // stop retrying
      },
      // 1 = reconnect only; the failed MULTI is retried as a whole by setVal
      reconnectOnError: (error) => (error.message.startsWith(READONLY_ERROR_PREFIX) ? 1 : false),
      tls: {},
    });
    this.client.on('ready', () => {
      logger.info(`Connected to redis at ${this.host}:${this.port}`);
    });
  },

  async checkRedisConnectionReadyState() {
    try {
      await this.client.connect();
    } catch (error) {
      return new Promise((resolve) => {
        this.client.on('ready', () => {
          resolve();
        });
      });
    }
    return Promise.resolve();
  },

  /**
   * Checks connection with redis and if not connected, tries to connect and throws error if connection request fails
   */
  async checkAndConnectConnection() {
    if (!this.client || this.client.status === 'end') {
      this.init();
    }
    if (this.client.status !== 'ready') {
      await Promise.race([this.checkRedisConnectionReadyState(), timeoutPromise()]);
    }
  },
  /**
   * Used to get value from redis depending on the key and the expected value type
   * @param {*} hashKey parent key
   * @param {*} isObjExpected false if fetched value can not be json
   * @param {*} key  key for which value needs to be extracted, required if isObjExpected is true
   * @returns value which can be json or string or number
   * storage of data in case isObjExpected is true
   * hashKey:{
   * key1: {internalKey1:val1},
   * key2: {internalKey2:val2},
   * }
   */
  async getVal(hashKey, isObjExpected = true) {
    try {
      await this.checkAndConnectConnection(); // check if redis is connected and if not, connect
      let redisVal;
      if (isObjExpected === true) {
        redisVal = await this.client.hgetall(hashKey);
        return redisVal;
      }
      return this.client.get(hashKey);
    } catch (e) {
      stats.increment('redis_error', {
        operation: 'get',
      });
      logger.error(`Error getting value from Redis: ${e}`);
      throw new RedisError(`Error getting value from Redis: ${e}`);
    }
  },
  /**
   * Writes the value and its TTL in one MULTI transaction, connecting first if needed
   */
  async writeVal(key, value, expiryTimeInSec) {
    await this.checkAndConnectConnection();
    if (typeof value === 'object') {
      const valueToStore = value.map((element) => {
        if (typeof element === 'object') {
          return JSON.stringify(element);
        }
        return element;
      });
      await this.client
        .multi()
        .hmset(key, ...valueToStore)
        .expire(key, expiryTimeInSec)
        .exec();
    } else {
      await this.client.multi().set(key, value).expire(key, expiryTimeInSec).exec();
    }
  },
  /**
   * Used to set value in redis depending on the key and the value type
   * @param {*} key key for which value needs to be stored
   * @param {*} value to be stored in redis send it in array format [field1, value1, field2, value2]
   *                  if Value is an object
   * @param {*} expiryTimeInSec expiry time of data in redis by default 1 hr
   *
   * Retries the write once on failover errors; safe to replay as it sets a fixed value and TTL.
   */
  async setVal(key, value, expiryTimeInSec = process.env.REDIS_EXPIRY_TIME_IN_SEC || 3600) {
    try {
      await this.writeVal(key, value, expiryTimeInSec).catch((e) => {
        if (!isFailoverWriteError(e)) {
          throw e;
        }
        logger.warn(`Retrying Redis write after failover error: ${e}`);
        return this.writeVal(key, value, expiryTimeInSec);
      });
    } catch (e) {
      stats.increment('redis_error', {
        operation: 'set',
      });
      logger.error(`Error setting value in Redis due ${e}`);
      throw new RedisError(`Error setting value in Redis due ${e}`);
    }
  },
  async disconnect() {
    logger.info(`Disconnecting from redis at ${this.host}:${this.port}`);
    if (this.client) {
      this.client.disconnect();
    }
  },
};

module.exports = { RedisDB };
