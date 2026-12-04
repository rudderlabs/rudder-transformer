import { z } from 'zod';
import { getDestinationVersion } from '../../../util/utils';
import { OAUTH_ACCOUNT_DEFINITION } from './constants';

const V1_SUBDOMAIN_PATTERN = /^[\da-z](?:[\da-z-]*[\da-z])?$/i;
const OAUTH_SUBDOMAIN_PATTERN = /^[\dA-Za-z](?:[\dA-Za-z-]{0,61}[\dA-Za-z])?$/;
const id = z.union([z.string(), z.number(), z.null()]).optional();
const legacyValue = z.unknown().optional();
const legacyFlag = z.union([z.boolean(), z.string(), z.null()]).optional();

const config = z
  .object({
    domain: z.string().optional(),
    email: z.string().optional(),
    apiToken: z.string().optional(),
    rudderAccountId: z.string().optional(),
    createUsersAsVerified: legacyFlag,
    sendGroupCallsWithoutUserId: legacyFlag,
    removeUsersFromOrganization: legacyFlag,
    searchByExternalId: legacyFlag,
  })
  .passthrough();

const message = z
  .object({
    type: z.string().optional(),
    userId: id,
    groupId: id,
    properties: legacyValue,
    traits: legacyValue,
  })
  .passthrough();

export const zendeskInputSchema = z
  .object({
    message,
    destination: z
      .object({
        ID: z.string().optional(),
        Config: config,
        version: z.number().optional(),
        deliveryAccount: z
          .object({
            id: z.string().optional(),
            accountDefinitionName: z.string().optional(),
            options: z.object({ subdomain: z.string().optional() }).passthrough().optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough(),
    metadata: z
      .object({
        jobId: z.number().optional(),
        destinationId: z.string().optional(),
        secret: z.object({ accessToken: z.string().optional() }).passthrough().nullish(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough()
  .superRefine((input, ctx) => {
    const { Config, version, deliveryAccount } = input.destination;
    const fail = (path: (string | number)[], errorMessage: string): void => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: errorMessage });
    };
    if (getDestinationVersion(version) >= 2) {
      if (
        !Config.rudderAccountId ||
        deliveryAccount?.accountDefinitionName !== OAUTH_ACCOUNT_DEFINITION ||
        deliveryAccount?.id !== Config.rudderAccountId
      )
        fail(
          ['destination', 'Config', 'rudderAccountId'],
          'Zendesk v2 requires a linked OAuth account',
        );
      const subdomain = deliveryAccount?.options?.subdomain;
      if (!subdomain || !OAUTH_SUBDOMAIN_PATTERN.test(subdomain)) {
        fail(
          ['destination', 'deliveryAccount', 'options', 'subdomain'],
          'Zendesk v2 requires a valid OAuth account subdomain',
        );
      }
      if (!input.metadata?.secret?.accessToken) {
        fail(
          ['destination', 'Config', 'rudderAccountId'],
          'Zendesk OAuth access token is unavailable',
        );
      }
    } else {
      if (!Config.domain || !V1_SUBDOMAIN_PATTERN.test(Config.domain)) {
        fail(['destination', 'Config', 'domain'], 'Invalid Zendesk subdomain');
      }
      if (!Config.email || !Config.apiToken) {
        fail(['destination', 'Config'], 'Zendesk email and API token are required');
      }
    }
  });

export type ZendeskInput = z.infer<typeof zendeskInputSchema>;
export type ZendeskMessage = ZendeskInput['message'];

export type ZendeskRecord = Record<string, unknown>;
export type ZendeskUser = ZendeskRecord & { id?: unknown; email?: unknown };
export type ZendeskIdentity = ZendeskRecord & {
  id?: unknown;
  type?: unknown;
  value?: unknown;
  primary?: unknown;
};
export type ZendeskResponse = ZendeskRecord & {
  user?: unknown;
  organization?: unknown;
  users?: unknown;
  identities?: unknown;
  organization_memberships?: unknown;
  count?: unknown;
  next_page?: unknown;
};
