import identifyMapping from './data/ZDIdentifyConfig.json';
import groupMapping from './data/ZDGroupConfig.json';
import { getDestinationVersion } from '../../../util/utils';

export const BASE_PATH = '/api/v2/';
export const USER_FIELDS = 'user_fields';
export const ORGANIZATION_FIELDS = 'organization_fields';
// Keep custom-field exclusions aligned with the legacy transformer during gradual rollout.
// eslint-disable-next-line @typescript-eslint/no-var-requires,global-require,import/extensions
export const FIELD_DEFAULTS = require('./config.js').defaultFields as Record<string, string[]>;

export const MAPPINGS = { identify: identifyMapping, group: groupMapping };
// eslint-disable-next-line @typescript-eslint/no-var-requires,global-require,import/extensions
const { DEFAULT_HEADERS, V2_MARKETPLACE_HEADERS } = require('./config.js') as {
  DEFAULT_HEADERS: Record<string, string>;
  V2_MARKETPLACE_HEADERS: Record<string, string>;
};

export const getMarketplaceHeaders = (version?: number): Record<string, string> =>
  getDestinationVersion(version) >= 2 ? V2_MARKETPLACE_HEADERS : DEFAULT_HEADERS;

export const OAUTH_ACCOUNT_DEFINITION = 'DESTINATION_ZENDESK_OAUTH';
