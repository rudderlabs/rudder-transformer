import utils from '../../../../src/v0/util';

const ANONYMOUS_ID = '97fcd7b2-cc24-47d7-b776-057b7b199513';
const defaultMockFns = () => {
  jest.spyOn(utils, 'generateUUID').mockReturnValue(ANONYMOUS_ID);
};

// FullStory-like webhook body: the user ID sits in the body, which lands under `properties`.
const userIdBody = {
  user_id: 'user-123',
  numeric_id: 42,
  empty_id: '',
  blank_id: '   ',
  bool_id: true,
  object_id: { id: 'nested' },
  array_id: ['user-123'],
  items: [{ id: 'item-user' }],
  data: { user: { id: 'deep-user' } },
};

type UserIdPathCase = {
  title: string;
  config: Record<string, unknown>;
  userId?: string;
};

const userIdPathCases: UserIdPathCase[] = [
  {
    title: 'top-level body field',
    config: { userIdPath: 'properties.user_id' },
    userId: 'user-123',
  },
  {
    title: 'nested body field',
    config: { userIdPath: 'properties.data.user.id' },
    userId: 'deep-user',
  },
  {
    title: 'surrounding whitespace in the path is trimmed',
    config: { userIdPath: '  properties.user_id  ' },
    userId: 'user-123',
  },
  {
    title: 'numeric value becomes a string',
    config: { userIdPath: 'properties.numeric_id' },
    userId: '42',
  },
  { title: 'path not present in the body', config: { userIdPath: 'properties.missing' } },
  { title: 'empty string value', config: { userIdPath: 'properties.empty_id' } },
  { title: 'whitespace-only value', config: { userIdPath: 'properties.blank_id' } },
  { title: 'boolean value', config: { userIdPath: 'properties.bool_id' } },
  { title: 'object value', config: { userIdPath: 'properties.object_id' } },
  { title: 'array value', config: { userIdPath: 'properties.array_id' } },
  { title: 'bracket array index is rejected', config: { userIdPath: 'properties.items[0].id' } },
  { title: 'braces are rejected', config: { userIdPath: 'properties.items{0}.id' } },
  { title: 'numeric segment is rejected', config: { userIdPath: 'properties.items.0.id' } },
  { title: 'JSONPath syntax is rejected', config: { userIdPath: '$.properties.user_id' } },
  { title: 'consecutive dots are rejected', config: { userIdPath: 'properties..user_id' } },
  {
    title: 'inherited property is not read',
    config: { userIdPath: 'properties.constructor.name' },
  },
  { title: 'prototype key is not read', config: { userIdPath: 'properties.__proto__' } },
  { title: 'string length is not read', config: { userIdPath: 'properties.user_id.length' } },
  { title: 'array length is not read', config: { userIdPath: 'properties.array_id.length' } },
  { title: 'empty path', config: { userIdPath: '' } },
  { title: 'non-string path', config: { userIdPath: 123 } },
];

const userIdPathRequest = (config: Record<string, unknown>) => ({
  request: {
    body: JSON.stringify(userIdBody),
    method: 'POST',
    url: '/v1/webhook?writeKey=write_key',
    proto: 'HTTP/1.1',
    headers: {
      'Content-Type': ['application/json'],
    },
    query_parameters: {
      writeKey: ['write_key'],
    },
  },
  source: {
    Config: config,
  },
});

const userIdPathOutput = (userId?: string) => ({
  output: {
    batch: [
      {
        type: 'track',
        event: 'webhook_source_event',
        properties: userIdBody,
        anonymousId: ANONYMOUS_ID,
        ...(userId !== undefined && { userId }),
        context: {},
      },
    ],
  },
});

export const data = [
  {
    name: 'webhook',
    // One request per entry in userIdPathCases; each case's title says what it covers.
    description: 'userIdPath maps a body field to userId',
    module: 'source',
    version: 'v2',
    input: {
      request: {
        body: userIdPathCases.map((c) => userIdPathRequest(c.config)),
      },
    },
    output: {
      response: {
        status: 200,
        body: userIdPathCases.map((c) => userIdPathOutput(c.userId)),
      },
    },
  },
  {
    name: 'webhook',
    description: 'userIdPath reads from request details in context when they are enabled',
    module: 'source',
    version: 'v2',
    input: {
      request: {
        body: [
          {
            request: {
              body: JSON.stringify({ prop1: 'value1' }),
              method: 'POST',
              url: '/v1/webhook?writeKey=write_key&uid=query-user',
              proto: 'HTTP/1.1',
              headers: {
                'Accept-Encoding': ['gzip'],
                'User-Agent': ['Go-http-client/1.1'],
                'X-Forwarded-For': ['192.0.2.30'],
                Connection: ['keep-alive'],
                'Content-Length': ['18'],
                'Content-Type': ['application/json'],
              },
              query_parameters: {
                uid: ['query-user'],
                writeKey: ['write_key'],
              },
            },
            source: {
              Config: {
                putRequestDetailsInContext: true,
                userIdPath: 'context.query_parameters.uid',
              },
            },
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: {
              batch: [
                {
                  type: 'track',
                  event: 'webhook_source_event',
                  properties: { prop1: 'value1' },
                  anonymousId: ANONYMOUS_ID,
                  userId: 'query-user',
                  context: {
                    method: 'POST',
                    url: '/v1/webhook?writeKey=write_key&uid=query-user',
                    proto: 'HTTP/1.1',
                    headers: {
                      'Accept-Encoding': 'gzip',
                      'User-Agent': 'Go-http-client/1.1',
                      'X-Forwarded-For': '192.0.2.30',
                      Connection: 'keep-alive',
                      'Content-Length': '18',
                      'Content-Type': 'application/json',
                    },
                    query_parameters: {
                      uid: 'query-user',
                      writeKey: 'write_key',
                    },
                  },
                },
              ],
            },
          },
        ],
      },
    },
  },
  {
    name: 'webhook',
    description: 'successful webhook request with query params and headers',
    module: 'source',
    version: 'v2',
    input: {
      request: {
        body: [
          {
            request: {
              body: JSON.stringify({
                prop1: 'value1',
                prop2: 'value2',
              }),
              method: 'POST',
              url: '/v1/webhook?writeKey=write_key&query_param_key_1=query_param_value_1&query_param_key_2=query_param_value_2',
              proto: 'HTTP/1.1',
              headers: {
                'Accept-Encoding': ['gzip'],
                'User-Agent': ['Go-http-client/1.1'],
                'X-Forwarded-For': ['192.0.2.30'],
                Connection: ['keep-alive'],
                'Content-Length': ['35'],
                'Content-Type': ['application/json'],
              },
              query_parameters: {
                query_param_key_1: ['query_param_value_1'],
                query_param_key_2: ['query_param_value_2'],
                writeKey: ['write_key'],
              },
            },
            source: {
              Config: {
                putRequestDetailsInContext: true,
              },
            },
          },
          {
            request: {
              body: JSON.stringify({
                prop1: 'value1',
                prop2: 'value2',
              }),
              method: 'POST',
              url: '/v1/webhook?writeKey=write_key&query_param_key_1=query_param_value_1&query_param_key_2=query_param_value_2',
              proto: 'HTTP/1.1',
              headers: {
                Connection: ['keep-alive'],
                'Content-Length': ['35'],
                'Content-Type': ['application/json'],
              },
              query_parameters: {
                query_param_key_1: ['query_param_value_1'],
                query_param_key_2: ['query_param_value_2'],
                writeKey: ['write_key'],
              },
            },
            source: {
              Config: {
                putRequestDetailsInContext: false,
              },
            },
          },
          {
            request: {
              body: JSON.stringify({
                prop1: 'value1',
                prop2: 'value2',
              }),
              method: 'POST',
              url: '/v1/webhook?writeKey=write_key&query_param_key_1=query_param_value_1&query_param_key_2=query_param_value_2',
              proto: 'HTTP/1.1',
              headers: {
                Connection: ['keep-alive'],
                'Content-Length': ['35'],
                'Content-Type': ['application/json'],
              },
              query_parameters: {
                query_param_key_1: ['query_param_value_1'],
                query_param_key_2: ['query_param_value_2'],
                writeKey: ['write_key'],
              },
            },
            source: {},
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            output: {
              batch: [
                {
                  type: 'track',
                  event: 'webhook_source_event',
                  properties: {
                    prop1: 'value1',
                    prop2: 'value2',
                  },
                  anonymousId: ANONYMOUS_ID,
                  context: {
                    method: 'POST',
                    url: '/v1/webhook?writeKey=write_key&query_param_key_1=query_param_value_1&query_param_key_2=query_param_value_2',
                    proto: 'HTTP/1.1',
                    headers: {
                      'Accept-Encoding': 'gzip',
                      'User-Agent': 'Go-http-client/1.1',
                      'X-Forwarded-For': '192.0.2.30',
                      Connection: 'keep-alive',
                      'Content-Length': '35',
                      'Content-Type': 'application/json',
                    },
                    query_parameters: {
                      query_param_key_1: 'query_param_value_1',
                      query_param_key_2: 'query_param_value_2',
                      writeKey: 'write_key',
                    },
                  },
                },
              ],
            },
          },
          {
            output: {
              batch: [
                {
                  type: 'track',
                  event: 'webhook_source_event',
                  properties: {
                    prop1: 'value1',
                    prop2: 'value2',
                  },
                  anonymousId: ANONYMOUS_ID,
                  context: {},
                },
              ],
            },
          },
          {
            output: {
              batch: [
                {
                  type: 'track',
                  event: 'webhook_source_event',
                  properties: {
                    prop1: 'value1',
                    prop2: 'value2',
                  },
                  anonymousId: ANONYMOUS_ID,
                  context: {},
                },
              ],
            },
          },
        ],
      },
    },
  },
  {
    name: 'webhook',
    description: 'failed webhook request with malformed JSON body',
    module: 'source',
    version: 'v2',
    input: {
      request: {
        body: [
          {
            request: {
              body: '{"prop1": "value1", "prop2": "value2"',
              method: 'POST',
              url: '/v1/webhook?writeKey=write_key&query_param_key_1=query_param_value_1&query_param_key_2=query_param_value_2',
              proto: 'HTTP/1.1',
              headers: {
                Connection: ['keep-alive'],
                'Content-Length': ['35'],
                'Content-Type': ['application/json'],
                'Postman-Token': ['1d06ebe8-086f-44dd-916a-ad5ab26959f6'],
              },
              query_parameters: {
                query_param_key_1: ['query_param_value_1'],
                query_param_key_2: ['query_param_value_2'],
                writeKey: ['write_key'],
              },
            },
            source: {
              Config: {
                putRequestDetailsInContext: true,
              },
            },
          },
        ],
      },
    },
    output: {
      response: {
        status: 200,
        body: [
          {
            error: 'Malformed JSON in request body',
            statTags: {
              destinationId: 'Non determinable',
              errorCategory: 'transformation',
              implementation: 'native',
              module: 'source',
              srcType: 'webhook',
              workspaceId: 'Non determinable',
            },
            statusCode: 400,
          },
        ],
      },
    },
  },
].map((tc) => ({
  ...tc,
  mockFns: () => {
    defaultMockFns();
  },
}));
