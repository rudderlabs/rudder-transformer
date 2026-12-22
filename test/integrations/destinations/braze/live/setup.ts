import { pollUntil } from '@rudderstack/integrations-lib/build/live-test';
import type { RunContext } from '../../../live/types';
import { createUserWithAttributes, exportUserByAlias, exportUserByExternalId } from './api';
import { NESTED_ARRAY_ATTR, dedupExistingInitialAttrs, nestedArrayInitialAttrs } from './profiles';

// Alias-merge collapses two existing external_id profiles into one. Seed both up front — the "keep"
// profile (userId) and the "merge" profile (previousId) — so the merge request has real targets. The
// scenario is delivery-only (Braze merges asynchronously), so no marker attribute / read-back is used.
export const createMergeUsers = async (ctx: RunContext): Promise<void> => {
  const keepId = ctx.identity('user');
  const mergeId = ctx.identity('merge-user');
  await createUserWithAttributes(ctx, keepId, { first_name: 'CI-Merge-Keep' });
  await createUserWithAttributes(ctx, mergeId, { first_name: 'CI-Merge-Source' });
};

// Subscription-status set attaches to an existing external_id profile; create it first so the group
// status write lands on a settled user.
export const createSubscriptionUser = async (ctx: RunContext): Promise<void> => {
  await createUserWithAttributes(ctx, ctx.identity('user'), {
    first_name: 'CI-Subscription',
    email: ctx.email(),
  });
};

// Group membership attributes attach to an existing external_id profile. Create and settle it first
// so the group scenario verifies the transform's attribute write instead of depending on implicit
// profile creation timing in Braze.
export const createGroupUserAndWait = async (ctx: RunContext): Promise<void> => {
  const externalId = ctx.identity('user');
  await createUserWithAttributes(ctx, externalId, {
    first_name: 'CI-Group',
    email: ctx.email(),
  });
  await pollUntil(
    async () => {
      const p = await exportUserByExternalId(ctx, externalId);
      return { done: Boolean(p?.email), value: p };
    },
    {
      label: 'group user searchable',
      attempts: 9,
      delayMs: (n) => Math.min(1000 * 2 ** n, 16000),
    },
  );
};

// The merge needs an existing alias-only profile to act on, so wait until Braze returns it.
export const waitForAnonymousUser = async (ctx: RunContext): Promise<void> => {
  await pollUntil(
    async () => {
      const p = await exportUserByAlias(ctx, ctx.identity('anon'));
      return { done: Boolean(p?.email), value: p };
    },
    {
      label: 'anonymous user searchable',
      attempts: 9,
      delayMs: (n) => Math.min(1000 * 2 ** n, 16000),
    },
  );
};

// supportDedup existing-user scenario: create the user AND wait until it's returned by the export
// endpoint, so the transform's BrazeDedupUtility.doLookup (same /users/export/ids) reliably finds it
// in the store and takes the real dedup-reduce branch (rather than treating it as a fresh user).
export const createDedupUserAndWait = async (ctx: RunContext): Promise<void> => {
  const externalId = ctx.identity('user');
  await createUserWithAttributes(ctx, externalId, dedupExistingInitialAttrs(ctx));
  await pollUntil(
    async () => {
      const p = await exportUserByExternalId(ctx, externalId);
      return { done: Boolean(p?.email), value: p };
    },
    {
      label: 'dedup user searchable',
      attempts: 9,
      delayMs: (n) => Math.min(1000 * 2 ** n, 16000),
    },
  );
};

// supportDedup + nested-array mutation scenario: seed the user WITH a populated object array and wait
// until the array itself is returned by export, so the $update/$remove have real targets and the
// transform's dedup lookup finds the existing profile.
export const createDedupUserWithArrayAndWait = async (ctx: RunContext): Promise<void> => {
  const externalId = ctx.identity('user');
  await createUserWithAttributes(ctx, externalId, nestedArrayInitialAttrs(ctx));
  await pollUntil(
    async () => {
      const p = await exportUserByExternalId(ctx, externalId);
      const arr = p?.custom_attributes?.[NESTED_ARRAY_ATTR];
      return { done: Array.isArray(arr) && (arr as unknown[]).length > 0, value: p };
    },
    {
      label: 'dedup array user searchable',
      attempts: 9,
      delayMs: (n) => Math.min(1000 * 2 ** n, 16000),
    },
  );
};
