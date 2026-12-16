import { NetworkError, RetryableError } from '@rudderstack/integrations-lib';
import { REFRESH_TOKEN } from '../../../adapters/networkhandler/authConstants';
import { processDestinationIntegration } from '../../../services/destination/destinationIntegration/processDestinationIntegration';
import type { RouterTransformationRequestData } from '../../../types';
import { Integration } from './routerTransform';
import { ensureFields } from './lookup';
import { zendeskInputSchema } from './types';

jest.mock('./lookup', () => ({ ensureFields: jest.fn().mockResolvedValue(new Set()) }));

const request = jest.fn();
const baseUrl = 'https://example.zendesk.com/api/v2/';
const destination = {
  ID: 'test-dest',
  Name: 'zendesk',
  Enabled: true,
  WorkspaceID: 'zendesk-test',
  Transformations: [],
  version: 1,
  Config: { domain: 'example', email: 'u@example.com', apiToken: 'token' },
  DestinationDefinition: { Name: 'ZENDESK' },
} as unknown as RouterTransformationRequestData['destination'];
const input = (
  jobId: number,
  message: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
) =>
  ({
    destination: { ...destination, ...overrides },
    metadata: { jobId, workspaceId: 'zendesk-test', destinationId: 'test-dest' },
    message,
  }) as RouterTransformationRequestData;

beforeEach(() => {
  jest.clearAllMocks();
  request.mockReset();
  (ensureFields as jest.Mock).mockResolvedValue(new Set());
});

// Use the real router orchestration and schema, but intercept only the Zendesk HTTP client.
// Each response explicitly follows the exact request sequence expected in the scenario.
jest.mock('./utils', () => ({
  ...jest.requireActual('./utils'),
  createClient: (event: RouterTransformationRequestData) => ({
    baseUrl,
    destinationId: event.destination.ID,
    subdomain: 'example',
    accountId: (event.destination.Config as { rudderAccountId?: string }).rudderAccountId,
    headers: { Authorization: 'test' },
    request,
  }),
}));

const run = (...events: RouterTransformationRequestData[]) =>
  processDestinationIntegration(events, Integration, {});

describe('Zendesk framework router', () => {
  it('builds the track request when event is absent and sourceName is null', async () => {
    request.mockResolvedValueOnce({ users: [{ id: 22 }] });
    const event = input(
      47,
      { type: 'track', userId: 'uid', context: { traits: { email: 'n@example.com' } } },
      { Config: { ...destination.Config, sourceName: null } },
    );
    event.metadata.secret = null;

    const [response] = await run(event);

    expect(response.statusCode).toBe(200);
    expect(response.batchedRequest).toMatchObject({
      body: { JSON: { event: { source: 'Rudder' }, profile: { source: 'Rudder' } } },
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('completes identify writes at transform time and emits exactly one request-free 299', async () => {
    (ensureFields as jest.Mock).mockResolvedValueOnce(new Set(['custom']));
    request.mockResolvedValueOnce({ user: { id: 123 } });
    const event = input(1, {
      type: 'identify',
      userId: 'uid',
      traits: { name: 'N', email: 'n@example.com', custom: 'v' },
    });

    const responses = await run(event);

    expect(ensureFields).toHaveBeenCalledWith(
      expect.anything(),
      'user_fields',
      event.message.traits,
    );
    expect(request).toHaveBeenCalledWith('post', 'users/create_or_update.json', {
      user: {
        name: 'N',
        email: 'n@example.com',
        external_id: 'uid',
        user_fields: { id: 'uid', custom: 'v' },
      },
    });
    expect(responses).toEqual([
      {
        metadata: [event.metadata],
        destination: event.destination,
        batched: false,
        statusCode: 299,
      },
    ]);
    expect(responses[0]).not.toHaveProperty('batchedRequest');
  });

  describe('identify primary email with searchByExternalId enabled', () => {
    const matchingEmails = [
      { name: 'exactly matching', sent: 'new@example.com', returned: 'new@example.com' },
      {
        name: 'case and whitespace differences',
        sent: '  New@Example.com  ',
        returned: 'new@example.com',
      },
    ];
    const lookupEmails = [
      { name: 'a different primary email', returned: 'old@example.com' },
      { name: 'no primary email in the response', returned: undefined },
    ];

    it.each(matchingEmails)('skips identities for $name', async ({ sent, returned }) => {
      request.mockResolvedValueOnce({ user: { id: 22, email: returned } });
      const event = input(
        42,
        { type: 'identify', userId: 'uid', traits: { name: 'N', email: sent } },
        { Config: { ...destination.Config, searchByExternalId: true } },
      );

      expect(await run(event)).toEqual([
        {
          metadata: [event.metadata],
          destination: event.destination,
          batched: false,
          statusCode: 299,
        },
      ]);
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenNthCalledWith(1, 'post', 'users/create_or_update.json', {
        user: { name: 'N', email: sent, external_id: 'uid', user_fields: { id: 'uid' } },
      });
    });

    it.each(lookupEmails)('looks up identities for $name', async ({ returned }) => {
      request
        .mockResolvedValueOnce({ user: { id: 22, ...(returned ? { email: returned } : {}) } })
        .mockResolvedValueOnce({
          identities: [
            { id: 5, type: 'email', value: 'new@example.com', primary: false },
            { id: 6, type: 'email', value: 'old@example.com', primary: true },
          ],
        })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});
      const event = input(
        43,
        { type: 'identify', userId: 'uid', traits: { name: 'N', email: 'new@example.com' } },
        {
          Config: { ...destination.Config, searchByExternalId: true, createUsersAsVerified: true },
        },
      );

      expect(await run(event)).toEqual([
        {
          metadata: [event.metadata],
          destination: event.destination,
          batched: false,
          statusCode: 299,
        },
      ]);
      expect(request).toHaveBeenCalledTimes(4);
      expect(request).toHaveBeenNthCalledWith(1, 'post', 'users/create_or_update.json', {
        user: {
          name: 'N',
          email: 'new@example.com',
          external_id: 'uid',
          user_fields: { id: 'uid' },
          verified: true,
        },
      });
      expect(request).toHaveBeenNthCalledWith(2, 'get', 'users/22/identities');
      expect(request).toHaveBeenNthCalledWith(3, 'delete', 'users/22/identities/5');
      expect(request).toHaveBeenNthCalledWith(4, 'put', 'users/22/identities/6', {
        identity: { type: 'email', value: 'new@example.com', verified: true },
      });
    });

    it('still removes organization membership when the primary email matches', async () => {
      request
        .mockResolvedValueOnce({ user: { id: 22, email: 'new@example.com' } })
        .mockResolvedValueOnce({ users: [{ id: 22 }] })
        .mockResolvedValueOnce({ organization_memberships: [{ id: 8, organization_id: 99 }] })
        .mockResolvedValueOnce({});
      const event = input(
        44,
        {
          type: 'identify',
          userId: 'uid',
          traits: { name: 'N', email: 'new@example.com', company: { id: 99, remove: true } },
        },
        {
          Config: {
            ...destination.Config,
            searchByExternalId: true,
            removeUsersFromOrganization: true,
          },
        },
      );

      expect(await run(event)).toEqual([
        {
          metadata: [event.metadata],
          destination: event.destination,
          batched: false,
          statusCode: 299,
        },
      ]);
      expect(request).toHaveBeenCalledTimes(4);
      expect(request).toHaveBeenNthCalledWith(
        2,
        'get',
        'users/search.json?query=new%40example.com',
      );
      expect(request).toHaveBeenNthCalledWith(3, 'get', 'users/22/organization_memberships.json');
      expect(request).toHaveBeenNthCalledWith(
        4,
        'delete',
        'users/22/organization_memberships/8.json',
      );
    });
  });

  it('keeps a no-id identify separate from a track request in a mixed batch', async () => {
    request.mockResolvedValueOnce({ user: {} }).mockResolvedValueOnce({ users: [{ id: 22 }] });
    const identify = input(1, { type: 'identify', userId: 'uid', traits: { name: 'N' } });
    const track = input(2, {
      type: 'track',
      userId: 'uid',
      event: 'Bought',
      context: { traits: { email: 'n@example.com' } },
    });

    const responses = await run(identify, track);

    expect(responses).toHaveLength(2);
    expect(responses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          metadata: [identify.metadata],
          statusCode: 299,
        }),
        expect.objectContaining({ metadata: [track.metadata], statusCode: 200 }),
      ]),
    );
    expect(
      (responses.find((response) => response.statusCode === 200)?.batchedRequest as any)?.endpoint,
    ).toBe(`${baseUrl}users/22/events`);
  });

  it('creates an organization and delivers a membership request when absent', async () => {
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [{ id: 12 }] })
      .mockResolvedValueOnce({ organization_memberships: [] });
    const event = input(3, {
      type: 'group',
      userId: 'uid',
      groupId: 'org',
      traits: { name: 'Org' },
      context: { traits: { email: 'n@example.com' } },
    });

    const [response] = await run(event);

    expect(request).toHaveBeenNthCalledWith(1, 'post', 'organizations/create_or_update.json', {
      organization: { name: 'Org', external_id: 'org', organization_fields: { id: 'org' } },
    });
    expect((response.batchedRequest as any)?.endpoint).toBe(
      `${baseUrl}organization_memberships.json`,
    );
    expect((response.batchedRequest as any)?.body.JSON).toEqual({
      organization_membership: { user_id: 12, organization_id: 99 },
    });
  });

  it('propagates a duplicate-name rejection without a groupId and never creates a membership', async () => {
    request.mockRejectedValueOnce(new NetworkError('duplicate organization name', 422));
    const event = input(10, {
      type: 'group',
      userId: 'uid',
      traits: { name: 'Org' },
      context: { traits: { email: 'n@example.com' } },
    });
    const [response] = await run(event);
    expect(request).toHaveBeenCalledWith('post', 'organizations/create_or_update.json', {
      organization: { name: 'Org' },
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(response).toMatchObject({ statusCode: 400, metadata: [event.metadata] });
    expect(response.error).toBe(
      "Couldn't create user membership for user having external id uid as Organization Org wasn't created",
    );
    expect(response).not.toHaveProperty('batchedRequest');
  });

  it('suppresses a replayed group membership without sending another delivery request', async () => {
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [{ id: 12 }] })
      .mockResolvedValueOnce({ organization_memberships: [{ user_id: 12, organization_id: 99 }] });
    const event = input(4, {
      type: 'group',
      userId: 'uid',
      groupId: 'org',
      traits: { name: 'Org' },
      context: { traits: { email: 'n@example.com' } },
    });
    expect(await run(event)).toEqual([
      {
        metadata: [event.metadata],
        destination: event.destination,
        batched: false,
        statusCode: 299,
      },
    ]);
  });

  it('finds an existing membership on a later page without creating another one', async () => {
    const page = `${baseUrl}users/12/organization_memberships.json?page=2`;
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [{ id: 12 }] })
      .mockResolvedValueOnce({ organization_memberships: [], next_page: page })
      .mockResolvedValueOnce({
        organization_memberships: [{ organization_id: 99 }],
        next_page: null,
      });
    const event = input(7, {
      type: 'group',
      userId: 'uid',
      groupId: 'org',
      traits: { name: 'Org' },
      context: { traits: { email: 'n@example.com' } },
    });
    expect(await run(event)).toEqual([
      {
        metadata: [event.metadata],
        destination: event.destination,
        batched: false,
        statusCode: 299,
      },
    ]);
    expect(request).toHaveBeenNthCalledWith(4, 'get', page);
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('delivers a membership when the membership next page is invalid', async () => {
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [{ id: 12 }] })
      .mockResolvedValueOnce({
        organization_memberships: [],
        next_page: 'https://elsewhere.test/',
      });
    const [response] = await run(
      input(8, {
        type: 'group',
        userId: 'uid',
        groupId: 'org',
        traits: { name: 'Org' },
        context: { traits: { email: 'n@example.com' } },
      }),
    );
    expect(response.statusCode).toBe(200);
    expect((response.batchedRequest as any)?.endpoint).toBe(
      `${baseUrl}organization_memberships.json`,
    );
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('keeps a group with no userId on the deferred organization delivery path when configured', async () => {
    const event = input(
      5,
      { type: 'group', traits: { name: 'Org' } },
      {
        Config: { ...destination.Config, sendGroupCallsWithoutUserId: true },
      },
    );
    const [response] = await run(event);
    expect(request).not.toHaveBeenCalled();
    expect((response.batchedRequest as any)?.endpoint).toBe(
      `${baseUrl}organizations/create_or_update.json`,
    );
  });

  it('rejects a group without userId before touching organization fields', async () => {
    const [response] = await run(
      input(12, { type: 'group', traits: { name: 'Org', custom: 'value' } }),
    );
    expect(response.statusCode).toBe(400);
    expect(response.error).toContain('UserId is a mandatory field for group');
    expect(ensureFields).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('builds a framework track request for a v2 OAuth destination', async () => {
    request.mockResolvedValueOnce({ users: [{ id: 22 }] });
    const event = input(
      9,
      {
        type: 'track',
        userId: 'uid',
        event: 'Bought',
        context: { traits: { email: 'n@example.com' } },
      },
      {
        version: 2,
        Config: { rudderAccountId: 'account' },
        deliveryAccount: {
          id: 'account',
          accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
          options: { subdomain: 'example' },
        },
      },
    );
    event.metadata.secret = { accessToken: 'token' };
    const [response] = await run(event);
    expect(response.statusCode).toBe(200);
    expect(response.batchedRequest).toMatchObject({ headers: { Authorization: 'test' } });
  });

  it.each([
    ['missing', undefined],
    ['invalid', 'bad.domain'],
    ['too long', 'a'.repeat(64)],
  ])('rejects a %s v2 account subdomain as a configuration error', async (_, subdomain) => {
    const event = input(
      10,
      { type: 'track', userId: 'uid', event: 'Bought' },
      {
        version: 2,
        Config: { rudderAccountId: 'account' },
        deliveryAccount: {
          id: 'account',
          accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
          options: subdomain === undefined ? {} : { subdomain },
        },
      },
    );
    event.metadata.secret = { accessToken: 'token' };
    const [response] = await run(event);
    expect(response).toMatchObject({
      statusCode: 400,
      statTags: { errorCategory: 'dataValidation', errorType: 'configuration' },
    });
    expect(response.error).toContain(
      'destination.deliveryAccount.options.subdomain: Zendesk v2 requires a valid OAuth account subdomain',
    );
    expect(request).not.toHaveBeenCalled();
  });

  it('requires the destination-config subdomain for v1', async () => {
    const [response] = await run(
      input(11, { type: 'track' }, { Config: { email: 'u@example.com', apiToken: 'token' } }),
    );
    expect(response).toMatchObject({
      statusCode: 400,
      statTags: { errorCategory: 'dataValidation', errorType: 'configuration' },
    });
    expect(response.error).toContain('destination.Config.domain: Invalid Zendesk subdomain');
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects v2 without the linked OAuth account and token before doing any I/O', async () => {
    const event = input(6, { type: 'identify', userId: 'uid' }, { version: 2, Config: {} });
    const [response] = await run(event);
    expect(response.statusCode).toBe(400);
    expect(response.error).toContain('Zendesk v2 requires a linked OAuth account');
    expect(request).not.toHaveBeenCalled();
  });

  it.each(['Identify', 'Group', 'Track'])('dispatches capitalised %s', async (type) => {
    const message =
      type === 'Group'
        ? { type, userId: null, traits: { name: 'Org' } }
        : type === 'Track'
          ? { type, userId: 'uid', event: 'Bought', traits: { email: 'e@example.com' } }
          : { type, userId: 'uid', traits: { name: 'N' } };
    if (type === 'Identify') request.mockResolvedValueOnce({ user: { id: 1 } });
    if (type === 'Track') request.mockResolvedValueOnce({ users: [{ id: 1 }] });
    const config =
      type === 'Group'
        ? { ...destination.Config, sendGroupCallsWithoutUserId: 'true' }
        : destination.Config;
    const [response] = await run(input(20, message, { Config: config }));
    expect(response.statusCode).toBe(type === 'Identify' ? 299 : 200);
  });

  it.each(['constructor', 'toString', 'page'])(
    'rejects unsupported event type %s with a per-job 400',
    async (type) => {
      const [response] = await run(input(21, { type }));
      expect(response.statusCode).toBe(400);
      expect(response.error).toBe(`Event type ${type.toLowerCase()} is not supported`);
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('uses event email for a found track user even when Zendesk has a different email', async () => {
    request.mockResolvedValueOnce({ users: [{ id: 22, email: 'primary@example.com' }] });
    const [response] = await run(
      input(22, {
        type: 'track',
        userId: 'uid',
        event: 'Bought',
        context: { traits: { email: 'secondary@example.com' } },
      }),
    );
    expect((response.batchedRequest as any).body.JSON.profile.identifiers[0].value).toBe(
      'secondary@example.com',
    );
  });

  it('uses a newly created track user email and aborts when it is missing', async () => {
    const message = {
      type: 'track',
      userId: 'uid',
      event: 'Bought',
      traits: { name: 'N', email: 'event@example.com' },
    };
    request
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({ user: { id: 22, email: 'created@example.com' } });
    const [created] = await run(input(23, message));
    expect((created.batchedRequest as any).body.JSON.profile.identifiers[0].value).toBe(
      'created@example.com',
    );
    request
      .mockReset()
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({ user: { id: 22 } });
    const [missing] = await run(input(24, message));
    expect(missing.statusCode).toBe(400);
    expect(missing.error).toBe(
      'Failed to fetch user with email: event@example.com due to User email not found',
    );
  });

  it('returns the 4xx messages for track search and identify upsert', async () => {
    request.mockRejectedValueOnce(new NetworkError('raw', 403, {}, { error: 'Denied' }));
    const [trackResponse] = await run(
      input(25, {
        type: 'track',
        userId: 'uid',
        event: 'Bought',
        traits: { email: 'e@example.com' },
      }),
    );
    expect(trackResponse).toMatchObject({
      statusCode: 403,
      error: 'Failed to fetch user with email: e@example.com due to Denied',
    });
    request.mockReset().mockRejectedValueOnce(new NetworkError('raw', 422));
    const [identifyResponse] = await run(
      input(26, { type: 'identify', userId: 'uid', traits: { name: 'N' } }),
    );
    expect(identifyResponse).toMatchObject({
      statusCode: 422,
      error: '[Zendesk]: unable to create or update user',
    });
  });

  it('accepts numeric IDs, a numeric event, and nullable message values', async () => {
    request.mockResolvedValueOnce({ users: [{ id: 22 }] });
    const [trackResponse] = await run(
      input(27, {
        type: 'track',
        userId: 42,
        event: 123,
        properties: null,
        context: { traits: { email: 'e@example.com' } },
      }),
    );
    expect(trackResponse.statusCode).toBe(200);
    expect((trackResponse.batchedRequest as any).body.JSON.event.type).toBe(123);
    const [groupResponse] = await run(
      input(
        28,
        { type: 'group', userId: null, groupId: 123, traits: { name: 'Org' } },
        {
          Config: { ...destination.Config, sendGroupCallsWithoutUserId: 'true' },
        },
      ),
    );
    expect(groupResponse.statusCode).toBe(200);
    expect((groupResponse.batchedRequest as any).body.JSON.organization.external_id).toBe(123);
    const [nullTraits] = await run(input(29, { type: 'group', userId: 'uid', traits: null }));
    expect(nullTraits.error).toBe('Organisation Traits are missing. Aborting.');
  });

  it('still searches for organization removal after a 2xx upsert without an id', async () => {
    request.mockResolvedValueOnce({ user: {} });
    const [response] = await run(
      input(
        30,
        {
          type: 'identify',
          userId: 'uid',
          traits: { name: 'N', email: 'e@example.com', company: { id: 99, remove: true } },
        },
        {
          Config: {
            ...destination.Config,
            searchByExternalId: true,
            removeUsersFromOrganization: true,
          },
        },
      ),
    );
    expect(response.statusCode).toBe(299);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, 'get', 'users/search.json?query=e%40example.com');
  });

  it('removes the membership after an upsert without an id', async () => {
    request
      .mockResolvedValueOnce({ user: {} })
      .mockResolvedValueOnce({ users: [{ id: 77 }] })
      .mockResolvedValueOnce({ organization_memberships: [{ id: 5, organization_id: 99 }] })
      .mockResolvedValueOnce({});
    const [response] = await run(
      input(
        50,
        {
          type: 'identify',
          userId: 'uid',
          traits: { name: 'N', email: 'e@example.com', company: { id: 99, remove: true } },
        },
        { Config: { ...destination.Config, removeUsersFromOrganization: true } },
      ),
    );

    expect(response.statusCode).toBe(299);
    expect(request).toHaveBeenNthCalledWith(
      4,
      'delete',
      'users/77/organization_memberships/5.json',
    );
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('skips identity updates when the identity GET fails', async () => {
    request
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockRejectedValueOnce(new NetworkError('identities denied', 403));
    const [response] = await run(
      input(
        31,
        { type: 'identify', userId: 'uid', traits: { name: 'N', email: 'e@example.com' } },
        {
          Config: { ...destination.Config, searchByExternalId: true },
        },
      ),
    );
    expect(response.statusCode).toBe(299);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    { step: 'identities', refresh: true },
    { step: 'identities', refresh: false },
    { step: 'membership', refresh: true },
    { step: 'membership', refresh: false },
  ])('handles v2 $step lookup failure with refresh=$refresh', async ({ step, refresh }) => {
    const event = input(
      48,
      {
        type: 'identify',
        userId: 'uid',
        traits: { name: 'N', email: 'e@example.com', company: { id: 99, remove: true } },
      },
      {
        version: 2,
        Config: {
          rudderAccountId: 'account',
          searchByExternalId: step === 'identities',
          removeUsersFromOrganization: step === 'membership',
        },
        deliveryAccount: {
          id: 'account',
          accountDefinitionName: 'DESTINATION_ZENDESK_OAUTH',
          options: { subdomain: 'example' },
        },
      },
    );
    event.metadata.secret = { accessToken: 'token' };
    request.mockResolvedValueOnce({ user: { id: 22 } });
    if (step === 'membership') request.mockResolvedValueOnce({ users: [{ id: 77 }] });
    request.mockRejectedValueOnce(
      refresh
        ? new NetworkError('expired', 401, {}, { error: 'invalid_token' }, REFRESH_TOKEN)
        : new NetworkError('lookup denied', 403),
    );

    const [response] = await run(event);

    if (refresh) {
      expect(response).toMatchObject({ statusCode: 401, authErrorCategory: REFRESH_TOKEN });
      expect(response).not.toHaveProperty('batchedRequest');
    } else {
      expect(response.statusCode).toBe(299);
    }
    expect(request).toHaveBeenCalledTimes(step === 'identities' ? 2 : 3);
  });

  it('skips organization removal without an email and never sends DELETE', async () => {
    request.mockResolvedValueOnce({ user: { id: 22 } });
    const [response] = await run(
      input(
        32,
        {
          type: 'identify',
          userId: 'uid',
          traits: { name: 'N', company: { id: 99, remove: true } },
        },
        {
          Config: { ...destination.Config, removeUsersFromOrganization: true },
        },
      ),
    );
    expect(response.statusCode).toBe(299);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalledWith('delete', expect.anything());
  });

  it('uses the searched user and only the first membership with a strict organization ID', async () => {
    const event = input(
      33,
      {
        type: 'identify',
        userId: 'uid',
        traits: { name: 'N', email: 'e@example.com', company: { id: '99', remove: true } },
      },
      { Config: { ...destination.Config, removeUsersFromOrganization: true } },
    );
    request
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockResolvedValueOnce({ users: [{ id: 77 }] })
      .mockResolvedValueOnce({
        organization_memberships: [
          { id: 1, organization_id: 99 },
          { id: 2, organization_id: '99' },
        ],
      });
    expect((await run(event))[0].statusCode).toBe(299);
    expect(request).toHaveBeenNthCalledWith(3, 'get', 'users/77/organization_memberships.json');
    expect(request).toHaveBeenCalledTimes(3);
    request
      .mockReset()
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockResolvedValueOnce({ users: [{ id: 77 }] })
      .mockResolvedValueOnce({ organization_memberships: [{ id: 1, organization_id: 99 }] })
      .mockResolvedValueOnce({});
    event.message.traits = {
      name: 'N',
      email: 'e@example.com',
      company: { id: 99, remove: true },
    };
    expect((await run(event))[0].statusCode).toBe(299);
    expect(request).toHaveBeenNthCalledWith(
      4,
      'delete',
      'users/77/organization_memberships/1.json',
    );
  });

  it('swallows a failed organization-removal search and still completes identify', async () => {
    request
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockRejectedValueOnce(new NetworkError('search denied', 403));
    const [response] = await run(
      input(
        34,
        {
          type: 'identify',
          userId: 'uid',
          traits: { name: 'N', email: 'e@example.com', company: { id: 99, remove: true } },
        },
        { Config: { ...destination.Config, removeUsersFromOrganization: true } },
      ),
    );
    expect(response.statusCode).toBe(299);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('creates a group user after search 403 and returns 400 when creation fails', async () => {
    const event = input(35, {
      type: 'group',
      userId: 'uid',
      groupId: 'org',
      traits: { name: 'Org' },
      context: { traits: { name: 'User', email: 'e@example.com' } },
    });
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockRejectedValueOnce(new NetworkError('search denied', 403))
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockResolvedValueOnce({ organization_memberships: [] });
    const [response] = await run(event);
    expect(response.statusCode).toBe(200);
    expect(request).toHaveBeenNthCalledWith(
      3,
      'post',
      'users/create_or_update.json',
      expect.anything(),
    );
    request
      .mockReset()
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [] })
      .mockRejectedValueOnce(new NetworkError('create denied', 403));
    const [failed] = await run(event);
    expect(failed.statusCode).toBe(400);
    expect(failed.error).toBe("Couldn't find user: User");
  });

  it('returns 400 when group search fails without create-user traits', async () => {
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockRejectedValueOnce(new NetworkError('search denied', 403));
    const [response] = await run(
      input(38, {
        type: 'group',
        userId: 'uid',
        traits: { name: 'Org' },
        context: { traits: { email: 'e@example.com' } },
      }),
    );
    expect(response.statusCode).toBe(400);
    expect(response.error).toBe('User not found');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('returns 400 when a group user create returns 2xx without an id', async () => {
    request
      .mockResolvedValueOnce({ organization: { id: 99 } })
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({ user: {} });
    const [response] = await run(
      input(39, {
        type: 'group',
        userId: 'uid',
        traits: { name: 'Org' },
        context: { traits: { name: 'User', email: 'e@example.com' } },
      }),
    );
    expect(response.statusCode).toBe(400);
    expect(response.error).toBe("Couldn't find user: User");
  });

  it('delivers group membership after a failed or malformed membership lookup', async () => {
    const event = input(36, {
      type: 'group',
      userId: 'uid',
      groupId: 'org',
      traits: { name: 'Org' },
      context: { traits: { email: 'e@example.com' } },
    });
    for (const last of [
      new NetworkError('denied', 403),
      { organization_memberships: 'bad' },
      { organization_memberships: [null] },
    ]) {
      request
        .mockReset()
        .mockResolvedValueOnce({ organization: { id: 99 } })
        .mockResolvedValueOnce({ users: [{ id: 22 }] });
      if (last instanceof Error) request.mockRejectedValueOnce(last);
      else request.mockResolvedValueOnce(last);
      const [response] = await run(event);
      expect(response.statusCode).toBe(200);
      expect((response.batchedRequest as any).endpoint).toBe(
        `${baseUrl}organization_memberships.json`,
      );
    }
  });

  it.each(['search', 'membership'])(
    'retries group when the %s call has a transport failure',
    async (step) => {
      const event = input(49, {
        type: 'group',
        userId: 'uid',
        groupId: 'org',
        traits: { name: 'Org' },
        context: { traits: { email: 'e@example.com' } },
      });
      request.mockResolvedValueOnce({ organization: { id: 99 } });
      if (step === 'membership') request.mockResolvedValueOnce({ users: [{ id: 22 }] });
      request.mockRejectedValueOnce(new RetryableError('transport failed', 503));

      const [response] = await run(event);

      expect(response).toMatchObject({ statusCode: 503 });
      expect(response).not.toHaveProperty('batchedRequest');
      expect(request).toHaveBeenCalledTimes(step === 'search' ? 2 : 3);
    },
  );

  it('maps a successful organization upsert without an id to 400', async () => {
    request.mockResolvedValueOnce({ organization: {} }).mockResolvedValueOnce({ users: [] });
    const [response] = await run(
      input(37, {
        type: 'group',
        userId: 'uid',
        traits: { name: 'Org' },
        context: { traits: { email: 'e@example.com' } },
      }),
    );
    expect(response.statusCode).toBe(400);
    expect(response.error).toBe(
      "Couldn't create user membership for user having external id uid as Organization Org wasn't created",
    );
  });

  it.each([
    [
      'delete',
      { id: 5, type: 'email', value: 'e@example.com', primary: false },
      '[Zendesk]: unable to remove email from user',
    ],
    [
      'put',
      { id: 6, type: 'email', value: 'old@example.com', primary: true },
      '[Zendesk]: unable to update primary email of the user',
    ],
  ])('returns the %s identity error message and status', async (method, identity, errorMessage) => {
    request
      .mockResolvedValueOnce({ user: { id: 22 } })
      .mockResolvedValueOnce({ identities: [identity] })
      .mockRejectedValueOnce(new NetworkError('denied', 403));
    const [response] = await run(
      input(
        40,
        {
          type: 'identify',
          userId: 'uid',
          traits: { email: 'e@example.com', name: 'N' },
        },
        { Config: { ...destination.Config, searchByExternalId: true } },
      ),
    );
    expect(response).toMatchObject({ statusCode: 403, error: errorMessage });
    expect(request).toHaveBeenNthCalledWith(
      3,
      method,
      `users/22/identities/${identity.id}`,
      ...(method === 'put' ? [expect.anything()] : []),
    );
  });

  it('keeps raw type in missing user ID errors while dispatching capitalized types', async () => {
    const [response] = await run(
      input(41, { type: 'Track', event: 'Bought', traits: { email: 'e@example.com' } }),
    );
    expect(response).toMatchObject({
      statusCode: 400,
      error: 'UserId is a mandatory field for Track',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('uses the track error for a capitalized Track when user creation fails', async () => {
    request
      .mockResolvedValueOnce({ users: [] })
      .mockRejectedValueOnce(new NetworkError('create denied', 403));
    const [response] = await run(
      input(51, {
        type: 'Track',
        userId: 'uid',
        event: 'Bought',
        traits: { name: 'N', email: 'e@example.com' },
      }),
    );

    expect(response).toMatchObject({
      statusCode: 400,
      error: "Failed to fetch user with email: e@example.com due to Couldn't find user: N",
    });
    expect(request).toHaveBeenNthCalledWith(
      2,
      'post',
      'users/create_or_update.json',
      expect.anything(),
    );
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('reports missing group user ID before missing traits', async () => {
    const [response] = await run(input(42, { type: 'group' }));
    expect(response).toMatchObject({
      statusCode: 400,
      error: 'UserId is a mandatory field for group',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('routes a missing type through unsupported-event validation', async () => {
    const [response] = await run(input(43, { userId: 'uid' }));
    expect(response).toMatchObject({
      statusCode: 400,
      error: 'Event type undefined is not supported',
    });
  });

  it('uses the search count and accepts a truthy numeric track email', async () => {
    request
      .mockResolvedValueOnce({ count: 0, users: [{ id: 11, email: 'old@example.com' }] })
      .mockResolvedValueOnce({ user: { id: 22, email: 'created@example.com' } });
    const [response] = await run(
      input(44, {
        type: 'track',
        userId: 'uid',
        event: 123,
        context: { traits: { email: 777, name: 'N' } },
      }),
    );
    expect(response.statusCode).toBe(200);
    expect((response.batchedRequest as any).body.JSON).toMatchObject({
      event: { type: 123, description: 123 },
      profile: { identifiers: [{ type: 'email', value: 'created@example.com' }] },
    });
    expect(request).toHaveBeenNthCalledWith(1, 'get', 'users/search.json?query=777');
    expect(request).toHaveBeenNthCalledWith(
      2,
      'post',
      'users/create_or_update.json',
      expect.anything(),
    );
  });

  it.each([
    { traits: [], properties: 'text', context: { traits: 'text' } },
    { traits: 'text', properties: [], context: { traits: [] } },
  ])('accepts non-object message fields in the input schema', (values) => {
    const parsed = zendeskInputSchema.safeParse(
      input(45, { type: 'track', userId: 'uid', ...values }),
    );
    expect(parsed.success).toBe(true);
  });

  it('treats numeric zero user ID as absent', async () => {
    const [response] = await run(input(46, { type: 'identify', userId: 0, traits: { name: 'N' } }));
    expect(response).toMatchObject({
      statusCode: 400,
      error: 'UserId is a mandatory field for identify',
    });
    expect(request).not.toHaveBeenCalled();
  });
});
