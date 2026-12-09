const { get, has, isPlainObject } = require('lodash');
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

/**
 * Reads the configured userId from the webhook request body, which is the payload the
 * customer's tool sends, so the path matches what they know (e.g. `user_id`, not
 * `properties.user_id`). Returns undefined when the path is unset or invalid, or when the
 * value is not a non-empty string or a finite number.
 */
function getUserId(body, userIdPath) {
  const path = typeof userIdPath === 'string' ? userIdPath.trim() : '';
  if (!USER_ID_PATH_REGEX.test(path)) {
    return undefined;
  }
  // `has` checks every path segment is an own property; `get` alone would follow inherited
  // ones (e.g. `constructor.name` resolves to 'Object' on any body). The field's parent must
  // also be a plain object, because strings and arrays have an own `length` (`user_id.length`
  // would otherwise give every same-length ID one userId).
  const lastDot = path.lastIndexOf('.');
  const parent = lastDot === -1 ? body : get(body, path.slice(0, lastDot));
  const value = has(body, path) && isPlainObject(parent) ? get(body, path) : undefined;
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

  // MTU is counted from userId/anonymousId before user or destination transformations run,
  // so the userId has to be set here for it to count. Like other sources, generate an
  // anonymousId only when there is no userId: one of the two is enough.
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
