// Exact Zendesk HTTP calls for each router parity fixture, including write side effects.
export const expectedCalls: Record<string, string[]> = {
  'zendesk-parity-processor-0': ['GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json'],
  'zendesk-parity-processor-1': [],
  'zendesk-parity-processor-2': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-3': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-processor-4': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
  ],
  'zendesk-parity-processor-5': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'DELETE https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships/900004877903.json',
  ],
  'zendesk-parity-processor-6': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'DELETE https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships/900004877903.json',
  ],
  'zendesk-parity-processor-7': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-8': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-9': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=johnwick%40example.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-10': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=johnwick%40example.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-11': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=johnwick%40example.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-12': [],
  'zendesk-parity-processor-13': [],
  'zendesk-parity-processor-14': [
    'GET https://blendohelp.zendesk.com/api/v2/organization_fields.json',
  ],
  'zendesk-parity-processor-15': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-16': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'PUT https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7535981118877',
  ],
  'zendesk-parity-processor-17': [
    'GET https://rudderlabtest1.zendesk.com/api/v2/users/search.json?query=testemail1%40email',
    'POST https://rudderlabtest1.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-18': [
    'GET https://rudderlabtest2.zendesk.com/api/v2/users/search.json?query=testemail2%40email',
    'POST https://rudderlabtest2.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-19': [],
  'zendesk-parity-processor-20': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/911113780483/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'PUT https://rudderlabshelp.zendesk.com/api/v2/users/911113780483/identities/7534173321117',
  ],
  'zendesk-parity-processor-21': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/9111137804831/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-22': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/8111137804831/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-processor-23': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'DELETE https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7534173321117',
    'PUT https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7535981118877',
  ],
  'zendesk-parity-processor-24': [
    'GET https://rudderlabshelp1.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp1.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-router-0': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-router-1': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-router-2': [
    'GET https://rudderlabtest2.zendesk.com/api/v2/users/search.json?query=testemail2%40email',
    'POST https://rudderlabtest2.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-already-member': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-capitalized-group': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-capitalized-track': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=johnwick%40example.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-constructor': [],
  'zendesk-parity-null-traits': [],
  'zendesk-parity-capitalized-identify': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-numeric-identify': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-zero-user-group': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
  ],
  'zendesk-parity-org-upsert-failure': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-search-403-creates-user': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-user-not-found': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-create-user-failure': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-group-field-create': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-identify-field-create-403': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-malformed-field-entry': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-no-upsert-id-org-removal': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=n%40example.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    'DELETE https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships/123.json',
  ],
  'zendesk-parity-capitalized-track-create-failure': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-numeric-group': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
  ],
  'zendesk-parity-field-list-403': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-identities-403': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-upsert-without-id': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-found-user-email': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=secondary-parity%40example.com',
  ],
  'zendesk-parity-created-user-email': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=new-parity%40example.com',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
  'zendesk-parity-missing-type': [],
  'zendesk-parity-group-field-create-403': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=example124%40email.com',
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organization_fields.json',
    'POST https://rudderlabshelp.zendesk.com/api/v2/organizations/create_or_update.json',
  ],
  'zendesk-parity-track-count-zero': [
    'GET https://rudderlabshelp.zendesk.com/api/v2/users/search.json?query=777',
    'POST https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
  ],
};
