import { secret1, oauthToken } from './maskedSecrets';

export const v2Destination = {
  version: 2,
  Config: {
    rudderAccountId: 'zendesk-oauth-account',
    createUsersAsVerified: true,
    sendGroupCallsWithoutUserId: false,
    sourceName: 'Rudder',
  },
  deliveryAccount: {
    id: 'zendesk-oauth-account',
    accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
    options: { subdomain: 'rudderlabshelp' },
    secret: {},
  },
  DestinationDefinition: { Name: 'ZENDESK', DisplayName: 'Zendesk', ID: 'zendesk-definition' },
  Enabled: true,
  ID: 'zendesk-v2-destination',
  Name: 'zendesk',
  Transformations: [],
};

export const v1Destination = {
  ...v2Destination,
  version: 1,
  deliveryAccount: undefined,
  Config: {
    apiToken: secret1,
    email: 'myDummyUserName1',
    domain: 'rudderlabshelp',
    createUsersAsVerified: true,
    sendGroupCallsWithoutUserId: false,
  },
};

export const oauthMetadata = { jobId: 20, userId: 'u20', secret: { accessToken: oauthToken } };
export const v2Identify = {
  type: 'identify',
  userId: 'abcd-124',
  anonymousId: 'zendesk-v2-anonymous',
  traits: { name: 'abcd124', email: 'example124@email.com' },
};
export const v2Group = {
  type: 'group',
  userId: 'abcd-124',
  anonymousId: 'zendesk-v2-anonymous',
  traits: { name: 'test-org124', domainNames: 'cw124.com', email: 'group_email_124@xyz.com' },
  context: { traits: { name: 'abcd124', email: 'example124@email.com' } },
  groupId: 'group-124',
};
export const v2Track = {
  type: 'track',
  userId: 'abcd-124',
  anonymousId: 'zendesk-v2-anonymous',
  event: 'Signed Up',
  context: { traits: { email: 'example124@email.com', name: 'abcd124' } },
  properties: { plan: 'pro' },
};

export const v2Headers = {
  Authorization: `Bearer ${oauthToken}`,
  'Content-Type': 'application/json',
  'X-Zendesk-Marketplace-Name': 'RudderStack',
  'X-Zendesk-Marketplace-Organization-Id': '3339',
  'X-Zendesk-Marketplace-App-Id': '263241',
};
