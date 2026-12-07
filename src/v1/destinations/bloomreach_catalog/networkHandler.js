const { TransformerProxyError } = require('../../../v0/util/errorTypes');
const { proxyRequest, prepareProxyRequest } = require('../../../adapters/network');
const {
  processAxiosResponse,
  getDynamicErrorType,
} = require('../../../adapters/utils/networkUtils');
const { isHttpStatusSuccess } = require('../../../v0/util/index');
const tags = require('../../../v0/util/tags');

// Catalog response
// [
//   {
//     "errors": {
//       "properties": [
//         "Fields [field1, field2] are not properly defined."
//       ]
//     },
//     "queued": false,
//     "success": false
//   },
//   {
//     "success" : "True",
//     "queued" : "True",
//   },
// ]
const checkIfEventIsAbortableAndExtractErrorMessage = (element) => {
  if (element === null || typeof element !== 'object') {
    return { isAbortable: true, errorMsg: 'BLOOMREACH_CATALOG: Invalid result entry' };
  }
  if (element.success) {
    return { isAbortable: false, errorMsg: '' };
  }

  // Only plain string errors are joined; anything else can't be safely stringified.
  const errorParts = Object.values(element.errors || {}).flat();
  if (errorParts.every((err) => typeof err === 'string')) {
    return { isAbortable: true, errorMsg: errorParts.join(', ') };
  }
  return { isAbortable: true, errorMsg: 'BLOOMREACH_CATALOG: Command rejected by destination' };
};

const responseHandler = (responseParams) => {
  const { destinationResponse, rudderJobMetadata } = responseParams;

  const message = '[BLOOMREACH_CATALOG Response V1 Handler] - Request Processed Successfully';
  const responseWithIndividualEvents = [];
  const { response, status } = destinationResponse;

  if (isHttpStatusSuccess(status)) {
    if (!Array.isArray(response)) {
      throw new TransformerProxyError('BLOOMREACH_CATALOG: Unexpected response shape', 400);
    }
    if (response.length !== rudderJobMetadata.length) {
      throw new TransformerProxyError(
        'BLOOMREACH_CATALOG: Response length does not match request',
        400,
      );
    }
    // check for Partial Event failures and Successes
    response.forEach((event, idx) => {
      const proxyOutput = {
        statusCode: 200,
        error: 'success',
        metadata: rudderJobMetadata[idx],
      };
      // update status of partial event if abortable
      const { isAbortable, errorMsg } = checkIfEventIsAbortableAndExtractErrorMessage(event);
      if (isAbortable) {
        proxyOutput.error = errorMsg;
        proxyOutput.statusCode = 400;
      }
      responseWithIndividualEvents.push(proxyOutput);
    });
    return {
      status,
      message,
      destinationResponse,
      response: responseWithIndividualEvents,
    };
  }
  throw new TransformerProxyError(
    `BLOOMREACH_CATALOG: Error encountered in transformer proxy V1`,
    status,
    {
      [tags.TAG_NAMES.ERROR_TYPE]: getDynamicErrorType(status),
    },
    destinationResponse,
    '',
    responseWithIndividualEvents,
  );
};
function networkHandler() {
  this.proxy = proxyRequest;
  this.processAxiosResponse = processAxiosResponse;
  this.prepareProxy = prepareProxyRequest;
  this.responseHandler = responseHandler;
}
module.exports = { networkHandler };
