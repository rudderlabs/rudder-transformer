const { flattenQueryParams: flattenMapWithArrayValues } = require('@rudderstack/integrations-lib');
const {
  removeUndefinedAndNullValues,
  generateUUID,
  getBodyFromV2SpecPayload,
} = require('../../v0/util');

// Equivalent to the `userIdPath` regex in rudder-integrations-config (sources/webhook), minus the
// empty-string branch. Dot-separated field names only: no brackets, numeric indexes or
// wildcards.
const USER_ID_PATH_REGEX = /^[A-Z_a-z][\w-]{0,49}(\.[A-Z_a-z][\w-]{0,49}){0,9}$/;

// Walks own properties only, so a path such as `properties.constructor.name` cannot pick up
// inherited values (lodash `get` would return 'Object' for it on any body).
function getOwnValue(obj, path) {
  let current = obj;
  for (const key of path.split('.')) {
    if (
      current === null ||
      typeof current !== 'object' ||
      !Object.prototype.hasOwnProperty.call(current, key)
    ) {
      return undefined;
    }
    current = current[key];
  }
  return current;
}

/**
 * Reads the configured userId from the built event. Returns undefined when the path is
 * unset or invalid, or when the value is not a non-empty string or a finite number, so
 * events keep flowing with only an anonymousId.
 */
function getUserId(response, userIdPath) {
  const path = typeof userIdPath === 'string' ? userIdPath.trim() : '';
  if (!USER_ID_PATH_REGEX.test(path)) {
    return undefined;
  }
  const value = getOwnValue(response, path);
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
    anonymousId: generateUUID(),
  };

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

  // MTU is counted from userId/anonymousId before user or destination transformations run,
  // so the userId has to be set here for it to count.
  const userId = getUserId(response, payload.source.Config?.userIdPath);
  if (userId !== undefined) {
    response.userId = userId;
  }

  return response;
}

function process(payload) {
  const response = processEvent(payload);
  return removeUndefinedAndNullValues(response);
}

exports.process = process;
