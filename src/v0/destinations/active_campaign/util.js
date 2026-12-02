const { NetworkError } = require('@rudderstack/integrations-lib');
const truncateUtf8Bytes = require('truncate-utf8-bytes');
const {
  getDynamicErrorType,
  processAxiosResponse,
} = require('../../../adapters/utils/networkUtils');
const tags = require('../../util/tags');
const { isHttpStatusSuccess } = require('../../util');
const { HTTP_STATUS_CODES } = require('../../util/constant');

// A 2xx status on an error path means the destination returned a success code with an
// unexpected/non-JSON body (e.g. an HTML login page when the API key is invalid/expired).
// errorHandler is shared by both the processor and router flows, and surfacing a 2xx as an error
// breaks their response contract: a 2xx transform status must carry an output payload (router:
// `batchedRequest`, processor: `output`). rudder-server treats statusCode 200 as deliverable and
// then fails to unmarshal the absent payload ("unexpected EOF"), while a 2xx != 200 is silently
// marked succeeded (data loss). Coerce any 2xx to a retryable 5xx so the failure is reported
// honestly and events are not dropped.
const getNormalizedErrorStatus = (status) =>
  isHttpStatusSuccess(status) ? HTTP_STATUS_CODES.INTERNAL_SERVER_ERROR : status;

const MAX_RESPONSE_BYTES = 4 * 1024;
const MAX_MESSAGE_EXCERPT_BYTES = 512;
const TRUNCATION_MARKER = '... [truncated]';

const truncateUtf8 = (text, maxBytes) => {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  const budget = maxBytes - Buffer.byteLength(TRUNCATION_MARKER, 'utf8');
  return truncateUtf8Bytes(text, budget) + TRUNCATION_MARKER;
};

const boundResponse = (response) => {
  if (response === undefined || response === null) return response;
  const serialized = typeof response === 'string' ? response : JSON.stringify(response);
  return Buffer.byteLength(serialized, 'utf8') <= MAX_RESPONSE_BYTES
    ? response
    : truncateUtf8(serialized, MAX_RESPONSE_BYTES);
};

const errorHandler = (httpCallError, message) => {
  const { response, status } = processAxiosResponse(httpCallError);
  const destinationResponse = boundResponse(response);
  let msg = message;
  if (response) {
    const excerpt = truncateUtf8(JSON.stringify(destinationResponse), MAX_MESSAGE_EXCERPT_BYTES);
    msg = `${message} (${httpCallError.response?.statusText},${excerpt})`;
  }
  const errorStatus = getNormalizedErrorStatus(status);
  throw new NetworkError(
    msg,
    errorStatus,
    {
      [tags.TAG_NAMES.ERROR_TYPE]: getDynamicErrorType(errorStatus),
    },
    destinationResponse,
  );
};

const offsetLimitVarPath = 'response.data.meta.total';
const eventDataVarPath = 'properties.eventData';

module.exports = {
  MAX_RESPONSE_BYTES,
  MAX_MESSAGE_EXCERPT_BYTES,
  TRUNCATION_MARKER,
  errorHandler,
  getNormalizedErrorStatus,
  offsetLimitVarPath,
  eventDataVarPath,
};
