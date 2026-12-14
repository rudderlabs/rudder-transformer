import identifyMapping from './data/ZDIdentifyConfig.json';
import groupMapping from './data/ZDGroupConfig.json';
import { getDestinationVersion } from '../../../util/utils';

export const BASE_PATH = '/api/v2/';
export const baseUrlFor = (subdomain: string): string =>
  `https://${subdomain}.zendesk.com${BASE_PATH}`;
export const USER_FIELDS = 'user_fields';
export const ORGANIZATION_FIELDS = 'organization_fields';
export const MAX_FIELD_LIST_PAGES = 20;
export const FIELD_DEFAULTS: Record<string, string[]> = {
  [USER_FIELDS]: ['email', 'name', 'organizationId', 'timezone', 'phone', 'userId', 'id'],
  [ORGANIZATION_FIELDS]: ['name', 'domainNames', 'tags', 'groupId', 'url', 'deleted'],
};
export const V1_MARKETPLACE_HEADERS = {
  'X-Zendesk-Marketplace-Name': 'RudderStack',
  'X-Zendesk-Marketplace-Organization-Id': '3339',
  'X-Zendesk-Marketplace-App-Id': '263241',
};
// INT-7747: Zendesk assigned the v2 Marketplace app ID on submission, ahead of listing approval.
export const V2_MARKETPLACE_HEADERS: Record<string, string> = {
  'X-Zendesk-Marketplace-Name': 'RudderStack',
  'X-Zendesk-Marketplace-Organization-Id': '5495',
  'X-Zendesk-Marketplace-App-Id': '1325066',
};
export const getMarketplaceHeaders = (version?: number): Record<string, string> =>
  getDestinationVersion(version) >= 2 ? V2_MARKETPLACE_HEADERS : V1_MARKETPLACE_HEADERS;
export const MAPPINGS = { identify: identifyMapping, group: groupMapping };
export const OAUTH_ACCOUNT_DEFINITION = 'DESTINATION_ZENDESK_OAUTH';
