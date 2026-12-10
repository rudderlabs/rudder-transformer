import { NetworkError, RetryableError, ThrottledError } from '@rudderstack/integrations-lib';
import logger from '../../../logger';
import { group } from './group';
import { identify } from './identify';
import { ensureFields, fieldKeysCache } from './lookup';
import { MAX_FIELD_LIST_PAGES } from './constants';
import type { ZendeskClient } from './utils';

const request = jest.fn();
const baseUrl = 'https://example.zendesk.com/api/v2/';
const client = (destinationId: string, accountId?: string) =>
  ({
    baseUrl,
    destinationId,
    subdomain: 'example',
    accountId,
    request,
  }) as unknown as ZendeskClient;
const fields = { user_fields: [{ key: 'name' }], next_page: null };

beforeEach(() => request.mockReset());

describe('Zendesk custom field cache', () => {
  it('loads paginated keys once, then hits the destination/account-scoped cache', async () => {
    const current = client('pagination', 'oauth-A');
    request
      .mockResolvedValueOnce({ user_fields: [], next_page: `${baseUrl}user_fields.json?page=2` })
      .mockResolvedValueOnce({ user_fields: [{ key: 'custom' }], next_page: null });
    await ensureFields(current, 'user_fields', { custom: 'one' });
    await ensureFields(current, 'user_fields', { custom: 'two' });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, 'get', `${baseUrl}user_fields.json?page=2`);

    request.mockResolvedValueOnce(fields).mockResolvedValueOnce({ user_field: { key: 'other' } });
    await ensureFields(client('pagination', 'oauth-B'), 'user_fields', { other: 'value' });
    expect(request).toHaveBeenCalledWith('post', 'user_fields.json', {
      user_field: { title: 'other', active: true, key: 'other', description: 'other' },
    });
  });

  it.each([
    `${baseUrl}user_fields?page[size]=100&cursor=abc`,
    '/api/v2/user_fields.json?page%5Bafter%5D=abc',
  ])('reads valid next-page URL %s', async (next) => {
    request
      .mockResolvedValueOnce({ user_fields: [], next_page: next })
      .mockResolvedValueOnce({ user_fields: [{ key: 'paged' }], next_page: null });
    await ensureFields(client(`pages-${next}`), 'user_fields', { paged: 'value' });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, 'get', new URL(next, baseUrl).href);
  });

  it('writes through a created key without posting it twice', async () => {
    request.mockResolvedValueOnce(fields).mockResolvedValueOnce({ user_field: { key: 'new' } });
    const current = client('write-through');
    await ensureFields(current, 'user_fields', { new: 'first' });
    await ensureFields(current, 'user_fields', { new: 'second' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('stops an endless field list after the pagination cap without caching it', async () => {
    const current = client('endless-pages');
    request.mockImplementation(async (_method, path) => {
      const page = Number(new URL(path).searchParams.get('page') || 1);
      return { user_fields: [], next_page: `${baseUrl}user_fields.json?page=${page + 1}` };
    });
    await expect(ensureFields(current, 'user_fields', {})).rejects.toThrow(
      `Zendesk user_fields exceeded ${MAX_FIELD_LIST_PAGES} pages`,
    );
    expect(request).toHaveBeenCalledTimes(MAX_FIELD_LIST_PAGES);
    request.mockReset().mockResolvedValueOnce(fields);
    await ensureFields(current, 'user_fields', {});
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('refetches after the cache entry expires', async () => {
    request.mockResolvedValueOnce(fields);
    const current = client('expires');
    await ensureFields(current, 'user_fields', { name: 'first' });
    const key = JSON.stringify(['expires', 'example', undefined, 'user_fields']);
    fieldKeysCache.set(key, new Set(['name']), 0.01);
    await new Promise((resolve) => setTimeout(resolve, 25));
    request.mockResolvedValueOnce(fields);
    await ensureFields(current, 'user_fields', { name: 'second' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('writes through a duplicate-key 422 only when Zendesk confirms the key was taken', async () => {
    const current = client('422-duplicate');
    request.mockResolvedValueOnce(fields).mockRejectedValueOnce(
      new NetworkError(
        'duplicate',
        422,
        {},
        {
          errors: [{ field: 'key', description: 'has already been taken' }],
        },
      ),
    );
    await ensureFields(current, 'user_fields', { concurrent: 'v' });
    await ensureFields(current, 'user_fields', { concurrent: 'again' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('skips a non-duplicate 422 without caching the rejected field', async () => {
    const current = client('422-error');
    request
      .mockResolvedValueOnce(fields)
      .mockRejectedValueOnce(new NetworkError('invalid custom field', 422));
    await expect(ensureFields(current, 'user_fields', { invalid: 'v' })).resolves.toEqual(
      new Set(['invalid']),
    );
    request.mockResolvedValueOnce({ user_field: { key: 'invalid' } });
    await ensureFields(current, 'user_fields', { invalid: 'v' });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it.each(['first name', '123', 'bad-key'])(
    'omits invalid user field %s and still upserts the user',
    async (field) => {
      request.mockResolvedValueOnce(fields).mockResolvedValueOnce({ user: { id: 123 } });
      await identify(
        client(`invalid-${field}`),
        { type: 'identify', userId: 'uid', traits: { name: 'N', [field]: 'value' } },
        {},
      );
      expect(request).toHaveBeenCalledTimes(2);
      expect(request).toHaveBeenNthCalledWith(2, 'post', 'users/create_or_update.json', {
        user: { name: 'N', external_id: 'uid', user_fields: { id: 'uid' } },
      });
    },
  );

  it.each([400, 403, 422])(
    'keeps the trait after field-create %i and upserts the user',
    async (status) => {
      request
        .mockResolvedValueOnce(fields)
        .mockRejectedValueOnce(new NetworkError('invalid custom field', status))
        .mockResolvedValueOnce({ user: { id: 123 } });
      await identify(
        client(`permanent-${status}`),
        { type: 'identify', userId: 'uid', traits: { name: 'N', denied: 'value' } },
        {},
      );
      expect(request).toHaveBeenNthCalledWith(2, 'post', 'user_fields.json', expect.anything());
      expect(request).toHaveBeenNthCalledWith(3, 'post', 'users/create_or_update.json', {
        user: { name: 'N', external_id: 'uid', user_fields: { id: 'uid', denied: 'value' } },
      });
    },
  );

  it.each(['invalid key'])(
    'omits invalid organization field %s from a group delivery request',
    async (field) => {
      request.mockResolvedValueOnce({ organization_fields: [], next_page: null });
      const result = await group(
        client(`org-invalid-${field}`),
        { type: 'group', groupId: 'org', traits: { name: 'Org', [field]: 'value' } },
        { sendGroupCallsWithoutUserId: true },
      );
      expect(request).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        body: {
          organization: { name: 'Org', external_id: 'org', organization_fields: { id: 'org' } },
        },
      });
    },
  );

  it('creates details, notes and role organization fields and lets traits.id override groupId', async () => {
    request.mockResolvedValueOnce({ organization_fields: [], next_page: null });
    const result = await group(
      client('org-standard-trait-fields'),
      {
        type: 'group',
        groupId: 'group-id',
        traits: { name: 'Org', id: 'trait-id', details: 'D', notes: 'N', role: 'R' },
      },
      { sendGroupCallsWithoutUserId: true },
    );
    expect(request).toHaveBeenCalledTimes(5);
    expect(request.mock.calls.slice(1).map((call) => call[1])).toEqual([
      'organization_fields.json',
      'organization_fields.json',
      'organization_fields.json',
      'organization_fields.json',
    ]);
    expect(request.mock.calls.slice(1).map((call) => call[2].organization_field.key)).toEqual([
      'id',
      'details',
      'notes',
      'role',
    ]);
    expect(result).toMatchObject({
      body: {
        organization: {
          organization_fields: { id: 'trait-id', details: 'D', notes: 'N', role: 'R' },
        },
      },
    });
  });

  it('sets organization_fields.id from traits even without groupId', async () => {
    request.mockResolvedValueOnce({ organization_fields: [], next_page: null });
    const result = await group(
      client('org-trait-id'),
      { type: 'group', traits: { name: 'Org', id: 'trait-id' } },
      { sendGroupCallsWithoutUserId: true },
    );
    expect(result).toMatchObject({
      body: { organization: { organization_fields: { id: 'trait-id' } } },
    });
  });

  it('creates details, notes and role user fields and keeps them in the upsert payload', async () => {
    request.mockResolvedValueOnce(fields).mockResolvedValueOnce({ user: { id: 123 } });
    await identify(
      client('user-standard-trait-fields'),
      {
        type: 'identify',
        userId: 'uid',
        traits: { name: 'N', details: 'D', notes: 'N', role: 'R' },
      },
      {},
    );
    expect(request.mock.calls.slice(1, 4).map((call) => call[2].user_field.key)).toEqual([
      'details',
      'notes',
      'role',
    ]);
    expect(request).toHaveBeenNthCalledWith(5, 'post', 'users/create_or_update.json', {
      user: {
        name: 'N',
        external_id: 'uid',
        user_fields: {
          id: 'uid',
          details: 'D',
          notes: 'N',
          role: 'R',
        },
      },
    });
  });

  it.each([403, 422])(
    'skips organization field-create %i and still sends the group',
    async (status) => {
      request
        .mockResolvedValueOnce({ organization_fields: [], next_page: null })
        .mockRejectedValueOnce(new NetworkError('invalid field', status));
      const result = await group(
        client(`org-permanent-${status}`),
        { type: 'group', groupId: 'org', traits: { name: 'Org', denied: 'value' } },
        { sendGroupCallsWithoutUserId: true },
      );
      expect(request).toHaveBeenCalledTimes(2);
      expect(request).toHaveBeenNthCalledWith(2, 'post', 'organization_fields.json', {
        organization_field: { title: 'denied', active: true, key: 'denied', description: 'denied' },
      });
      expect(result).toMatchObject({
        body: {
          organization: {
            name: 'Org',
            external_id: 'org',
            organization_fields: { id: 'org', denied: 'value' },
          },
        },
      });
    },
  );

  it.each([
    ['429', new ThrottledError('throttled')],
    ['5xx', new RetryableError('server error', 503)],
  ])('propagates field-create %s for retry', async (name, error) => {
    request.mockResolvedValueOnce(fields).mockRejectedValueOnce(error);
    await expect(
      identify(
        client(`retry-${name}`),
        { type: 'identify', userId: 'uid', traits: { name: 'N', custom: 'value' } },
        {},
      ),
    ).rejects.toBe(error);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    { name: 'cross-account URL', next: 'https://attacker.example/user_fields.json' },
    { name: 'other Zendesk path', next: `${baseUrl}user_fields.json.evil` },
    {
      name: 'cross-account prefix',
      next: 'https://example.zendesk.com.evil/api/v2/user_fields.json',
    },
    { name: 'pagination cycle', next: `${baseUrl}user_fields.json` },
  ])('ignores $name and refetches on the next event', async ({ next, name }) => {
    const current = client(`malformed-${name}`);
    const warn = jest.spyOn(logger, 'warn');
    request.mockResolvedValueOnce({ user_fields: [], next_page: next });
    await expect(ensureFields(current, 'user_fields', {})).resolves.toEqual(new Set());
    expect(request).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'Zendesk field list unavailable; continuing without a cache entry',
      {
        destinationId: `malformed-${name}`,
        type: 'user_fields',
        error: 'Invalid Zendesk user_fields pagination',
      },
    );
    request.mockReset().mockResolvedValueOnce(fields);
    await ensureFields(current, 'user_fields', {});
    expect(request).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('upserts the user with valid traits after a malformed field list and leaves the cache empty', async () => {
    const current = client('malformed-field-list');
    const warn = jest.spyOn(logger, 'warn');
    request
      .mockResolvedValueOnce({ user_fields: 'invalid', next_page: null })
      .mockResolvedValueOnce({ user: { id: 123 } });
    const result = await identify(
      current,
      { type: 'identify', userId: 'uid', traits: { name: 'N', custom: 'v' } },
      {},
    );
    expect(result).toEqual({ alreadyDelivered: true });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, 'post', 'users/create_or_update.json', {
      user: { name: 'N', external_id: 'uid', user_fields: { id: 'uid', custom: 'v' } },
    });
    expect(warn).toHaveBeenCalledWith(
      'Zendesk field list unavailable; continuing without a cache entry',
      {
        destinationId: 'malformed-field-list',
        type: 'user_fields',
        error: 'Malformed Zendesk user_fields response',
      },
    );
    request.mockReset().mockResolvedValueOnce(fields);
    await ensureFields(current, 'user_fields', {});
    expect(request).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('upserts with custom traits after a field-list 403 and refetches next time', async () => {
    const current = client('field-list-403');
    const warn = jest.spyOn(logger, 'warn');
    request
      .mockRejectedValueOnce(new NetworkError('forbidden', 403))
      .mockResolvedValueOnce({ user: { id: 123 } });
    expect(
      await identify(
        current,
        { type: 'identify', userId: 'uid', traits: { name: 'N', custom: 'v' } },
        {},
      ),
    ).toEqual({ alreadyDelivered: true });
    expect(request).toHaveBeenNthCalledWith(2, 'post', 'users/create_or_update.json', {
      user: { name: 'N', external_id: 'uid', user_fields: { id: 'uid', custom: 'v' } },
    });
    expect(warn).toHaveBeenCalledWith(
      'Zendesk field list unavailable; continuing without a cache entry',
      expect.objectContaining({ destinationId: 'field-list-403', type: 'user_fields' }),
    );
    request.mockReset().mockResolvedValueOnce(fields);
    await ensureFields(current, 'user_fields', {});
    expect(request).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it.each([401, 408])('skips a v1 field-create %i and still upserts', async (status) => {
    request
      .mockResolvedValueOnce(fields)
      .mockRejectedValueOnce(new NetworkError('field failed', status))
      .mockResolvedValueOnce({ user: { id: 123 } });
    await identify(
      client(`field-create-${status}`),
      { type: 'identify', userId: 'uid', traits: { name: 'N', custom: 'v' } },
      {},
    );
    expect(request).toHaveBeenNthCalledWith(3, 'post', 'users/create_or_update.json', {
      user: { name: 'N', external_id: 'uid', user_fields: { id: 'uid', custom: 'v' } },
    });
  });
});
