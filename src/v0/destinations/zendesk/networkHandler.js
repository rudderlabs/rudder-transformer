const { NetworkError } = require('@rudderstack/integrations-lib');
const {
  networkHandler: GenericNetworkHandler,
} = require('../../../adapters/networkhandler/genericNetworkHandler');
const { REFRESH_TOKEN } = require('../../../adapters/networkhandler/authConstants');
const { getDynamicErrorType } = require('../../../adapters/utils/networkUtils');
const { getDestinationVersion } = require('../../../util/utils');
const { TAG_NAMES } = require('../../util/tags');

function networkHandler() {
  GenericNetworkHandler.call(this);
  const genericResponseHandler = this.responseHandler;
  this.responseHandler = (responseParams) => {
    const { destinationResponse, destinationRequest } = responseParams;
    if (
      getDestinationVersion(destinationRequest?.destinationVersion) >= 2 &&
      destinationResponse.status === 401
    ) {
      throw new NetworkError(
        '[Zendesk]: OAuth access token was rejected',
        401,
        { [TAG_NAMES.ERROR_TYPE]: getDynamicErrorType(401) },
        destinationResponse,
        REFRESH_TOKEN,
      );
    }
    return genericResponseHandler(responseParams);
  };
}

module.exports = { networkHandler };
