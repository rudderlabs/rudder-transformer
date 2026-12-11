const { flattenQueryParams: flattenMapWithArrayValues } = require('@rudderstack/integrations-lib');
const {
  removeUndefinedAndNullValues,
  generateUUID,
  getBodyFromV2SpecPayload,
} = require('../../v0/util');

// Same as the `userIdPath` regex in rudder-integrations-config: dot-separated field names only.
const USER_ID_PATH_REGEX = /^[A-Z_a-z][\w-]{0,49}(\.[A-Z_a-z][\w-]{0,49}){0,9}$/;

// userId at `userIdPath` in the request body: a non-empty string, or a number as a string.
function getUserId(body, userIdPath) {
  const path = typeof userIdPath === 'string' ? userIdPath.trim() : '';
  if (!USER_ID_PATH_REGEX.test(path)) {
    return undefined;
  }
  // Own fields of JSON objects only: skips inherited keys, `length` and dotted keys.
  let value = body;
  for (const segment of path.split('.')) {
    const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!isObject || !Object.prototype.hasOwnProperty.call(value, segment)) {
      return undefined;
    }
    value = value[segment];
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return value;
  }
  return undefined;
}

function processEvent(payload) {
  const event = getBodyFromV2SpecPayload(payload);

  const putRequestDetailsInContext = Boolean(payload.source.Config?.putRequestDetailsInContext);

  const request = { ...payload.request };

  const response = {
    type: 'track',
    event: 'webhook_source_event',
    properties: event,
  };

  // MTU is counted before transformations, so userId must be set here.
  const userId = getUserId(event, payload.source.Config?.userIdPath);
  if (userId !== undefined) {
    response.userId = userId;
  } else {
    response.anonymousId = generateUUID();
  }

  if (putRequestDetailsInContext) {
    response.context = {
      method: request.method,
      url: request.url,
      proto: request.proto,
      headers: request.headers && flattenMapWithArrayValues(request.headers),
      query_parameters:
        request.query_parameters && flattenMapWithArrayValues(request.query_parameters),
    };
  }

  return response;
}

function process(payload) {
  const response = processEvent(payload);
  return removeUndefinedAndNullValues(response);
}

exports.process = process;
