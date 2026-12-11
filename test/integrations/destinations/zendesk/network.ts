import { authHeader1, authHeader3, authHeader5 } from './maskedSecrets';
export const networkCallsData = [
  {
    httpReq: {
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'GET',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    },
    httpRes: {
      data: {
        count: 3,
        next_page: null,
        previous_page: null,
        user_fields: [
          {
            active: true,
            created_at: '2020-03-18T08:19:58Z',
            description: 'birthday',
            id: 900000013606,
            key: 'birthday',
            position: 0,
            raw_description: 'birthday',
            raw_title: 'birthday',
            regexp_for_validation: null,
            system: false,
            title: 'birthday',
            type: 'text',
            updated_at: '2020-03-18T08:19:58Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000013606.json',
          },
          {
            active: true,
            created_at: '2020-03-23T17:38:44Z',
            description: 'age',
            id: 900000014483,
            key: 'age',
            position: 1,
            raw_description: 'age',
            raw_title: 'age',
            regexp_for_validation: null,
            system: false,
            title: 'age',
            type: 'text',
            updated_at: '2020-03-23T17:38:44Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000014483.json',
          },
          {
            active: true,
            created_at: '2020-03-23T17:38:44Z',
            description: 'firstname',
            id: 900000015106,
            key: 'firstname',
            position: 2,
            raw_description: 'firstname',
            raw_title: 'firstname',
            regexp_for_validation: null,
            system: false,
            title: 'firstname',
            type: 'text',
            updated_at: '2020-03-23T17:38:44Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000015106.json',
          },
        ],
      },
      status: 200,
    },
  },
  {
    httpReq: {
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'GET',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/organization_memberships.json',
    },
    httpRes: {
      data: {
        count: 1,
        next_page: null,
        organization_memberships: [
          {
            created_at: '2020-03-23T15:56:56Z',
            default: true,
            id: 900004877903,
            organization_id: 900001329943,
            updated_at: '2020-03-23T15:56:56Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/organization_memberships/900004877903.json',
            user_id: 900113780483,
          },
        ],
        previous_page: null,
      },
      status: 200,
    },
  },
  {
    httpReq: {
      data: {
        user_field: { active: true, description: 'country', key: 'country', title: 'country' },
      },
      headers: {
        Authorization: authHeader3,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields.json',
    },
    httpRes: {
      data: {
        count: 3,
        next_page: null,
        previous_page: null,
        user_fields: [
          {
            active: true,
            created_at: '2020-03-18T08:19:58Z',
            description: 'birthday',
            id: 900000013606,
            key: 'birthday',
            position: 0,
            raw_description: 'birthday',
            raw_title: 'birthday',
            regexp_for_validation: null,
            system: false,
            title: 'birthday',
            type: 'text',
            updated_at: '2020-03-18T08:19:58Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000013606.json',
          },
          {
            active: true,
            created_at: '2020-03-23T17:38:44Z',
            description: 'age',
            id: 900000014483,
            key: 'age',
            position: 1,
            raw_description: 'age',
            raw_title: 'age',
            regexp_for_validation: null,
            system: false,
            title: 'age',
            type: 'text',
            updated_at: '2020-03-23T17:38:44Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000014483.json',
          },
          {
            active: true,
            created_at: '2020-03-23T17:38:44Z',
            description: 'firstname',
            id: 900000015106,
            key: 'firstname',
            position: 2,
            raw_description: 'firstname',
            raw_title: 'firstname',
            regexp_for_validation: null,
            system: false,
            title: 'firstname',
            type: 'text',
            updated_at: '2020-03-23T17:38:44Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/user_fields/900000015106.json',
          },
        ],
      },
      status: 200,
    },
  },
  {
    httpReq: {
      headers: {
        Authorization: authHeader5,
        'Content-Type': 'application/json',
      },
      method: 'GET',
      url: 'https://blendohelp.zendesk.com/api/v2/organization_fields.json',
    },
    httpRes: { error: 'Request failed', status: 200 },
  },
  {
    httpReq: {
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'GET',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities',
    },
    httpRes: {
      data: {
        count: 2,
        identities: [
          {
            created_at: '2022-11-02T08:03:28Z',
            deliverable_state: 'deliverable',
            id: 7535981118877,
            primary: true,
            type: 'email',
            undeliverable_count: 0,
            updated_at: '2022-11-02T10:23:28Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/users/7533979645597/identities/7535981118877.json',
            user_id: 900113780483,
            value: 'example119@email.com',
            verified: false,
          },
          {
            created_at: '2022-11-02T04:23:46Z',
            deliverable_state: 'deliverable',
            id: 7534173321117,
            primary: false,
            type: 'email',
            undeliverable_count: 0,
            updated_at: '2022-11-02T10:23:28Z',
            url: 'https://rudderlabshelp.zendesk.com/api/v2/users/7533979645597/identities/7534173321117.json',
            user_id: 900113780483,
            value: 'example115@email.com',
            verified: true,
          },
        ],
        next_page: null,
        previous_page: null,
      },
      status: 200,
    },
  },
  {
    httpReq: {
      data: { identity: { type: 'email', value: 'example124@email.com', verified: true } },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'PUT',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7535981118877',
    },
    httpRes: {
      status: 200,
    },
  },
  {
    httpReq: {
      data: {
        user: {
          email: 'example@email.com',
          name: 'test-user-name',
          external_id: 'test-user-id',
          user_fields: { id: 'test-user-id' },
        },
      },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    },
    httpRes: {
      data: {
        user: {
          id: 911113780483,
          url: 'https://rudderlabshelp.zendesk.com/api/v2/users/911113780483.json',
          name: 'test-user-name',
          email: 'example@email.com',
          created_at: '2025-04-09T17:52:48Z',
          updated_at: '2025-04-09T17:58:06Z',
        },
      },
      status: 200,
    },
  },
  {
    httpReq: {
      data: { identity: { type: 'email', value: 'example@email.com', verified: false } },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'PUT',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/911113780483/identities/7534173321117',
    },
    httpRes: {
      status: 200,
    },
  },
  {
    httpReq: {
      data: {
        user: {
          email: 'example@email.com',
          name: 'test-user-name',
          external_id: 'test-user-id-no-primary-email',
          user_fields: { id: 'test-user-id-no-primary-email' },
          verified: true,
        },
      },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    },
    httpRes: {
      data: {
        user: {
          id: 9111137804831,
          url: 'https://rudderlabshelp.zendesk.com/api/v2/users/9111137804831.json',
          name: 'test-user-name',
          email: 'example@email.com',
          created_at: '2025-04-09T17:52:48Z',
          updated_at: '2025-04-09T17:58:06Z',
        },
      },
      status: 200,
    },
  },
  {
    httpReq: {
      data: {
        user: {
          email: 'example@email.com',
          name: 'test-user-name',
          external_id: 'test-user-id-with-same-primary-email',
          user_fields: { id: 'test-user-id-with-same-primary-email' },
          verified: true,
        },
      },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/create_or_update.json',
    },
    httpRes: {
      data: {
        user: {
          id: 8111137804831,
          url: 'https://rudderlabshelp.zendesk.com/api/v2/users/8111137804831.json',
          name: 'test-user-name',
          email: 'example@email.com',
          created_at: '2025-04-09T17:52:48Z',
          updated_at: '2025-04-09T17:58:06Z',
        },
      },
      status: 200,
    },
  },
  {
    httpReq: {
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'DELETE',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7534173321117',
    },
    httpRes: {
      status: 200,
    },
  },
  {
    httpReq: {
      data: { identity: { type: 'email', value: 'example115@email.com', verified: true } },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'PUT',
      url: 'https://rudderlabshelp.zendesk.com/api/v2/users/900113780483/identities/7535981118877',
    },
    httpRes: {
      status: 200,
    },
  },
  {
    httpReq: {
      method: 'GET',
      url: 'https://rudderlabshelp1.zendesk.com/api/v2/user_fields.json',
    },
    httpRes: {
      data: {
        user_fields: 'invalid_string_response',
      },
      status: 200,
    },
  },
  {
    httpReq: {
      data: {
        user: {
          name: 'abcd124',
          external_id: 'abcd-124',
          user_fields: { id: 'abcd-124' },
        },
      },
      headers: {
        Authorization: authHeader1,
        'Content-Type': 'application/json',
      },
      method: 'POST',
      url: 'https://rudderlabshelp1.zendesk.com/api/v2/users/create_or_update.json',
    },
    httpRes: {
      status: 200,
    },
  },
];
