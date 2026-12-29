const MAX_LEAD_IDS_SIZE = 300;
const DESTINATION = 'Marketo Static List';

const formatConfig = (destination) => ({
  ...destination.Config,
  ID: destination.ID, // cache key: must not be overridden by Config
});

module.exports = {
  DESTINATION,
  formatConfig,
  MAX_LEAD_IDS_SIZE,
};
