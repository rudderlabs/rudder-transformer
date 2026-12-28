const { ConfigurationError } = require('@rudderstack/integrations-lib');

// rudder-server mints the ID token through workload identity federation, so no key is stored.
const WORKLOAD_IDENTITY_FEDERATION = 'workloadIdentityFederation';

/**
 * validate destination config
 * @param {*} param0
 */
const validateDestinationConfig = ({ Config }) => {
  // throw error if google Cloud Function URL is not provided
  if (!Config.googleCloudFunctionUrl) {
    throw new ConfigurationError('[GCF]:: Url not found. Aborting');
  }
  if (
    Config.requireAuthentication &&
    Config.authMethod !== WORKLOAD_IDENTITY_FEDERATION &&
    !Config.credentials
  ) {
    throw new ConfigurationError(
      '[GCF]:: Service Account credentials are required if your function required authentication. Aborting',
    );
  }
};

/**
 * Create GoogleCloudFunction Batch payload based on the passed events
 * @param {*} events
 * @returns
 */

function generateBatchedPayload(events) {
  const metadata = [];
  // extracting destination
  // from the first event in a batch
  const { destination } = events[0];
  let batchEventResponse = events.map((event) => event.message);
  // Batch event into dest batch structure
  events.forEach((ev) => {
    metadata.push(ev.metadata);
  });
  batchEventResponse = {
    message: batchEventResponse,
    destination,
    metadata,
  };
  return batchEventResponse;
}

module.exports = {
  validateDestinationConfig,
  generateBatchedPayload,
};
