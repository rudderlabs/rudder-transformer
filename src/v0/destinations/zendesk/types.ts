import { z } from 'zod';
import { getDestinationVersion } from '../../../util/utils';
import { OAUTH_ACCOUNT_DEFINITION } from './constants';

const V1_SUBDOMAIN_PATTERN = /^[\da-z](?:[\da-z-]*[\da-z])?$/i;
const OAUTH_SUBDOMAIN_PATTERN = /^[\dA-Za-z](?:[\dA-Za-z-]{0,61}[\dA-Za-z])?$/;

const config = z
  .object({
    domain: z.string().optional(),
    email: z.string().optional(),
    apiToken: z.string().optional(),
    rudderAccountId: z.string().optional(),
    createUsersAsVerified: z.boolean().optional(),
    sendGroupCallsWithoutUserId: z.boolean().optional(),
    removeUsersFromOrganization: z.boolean().optional(),
    searchByExternalId: z.boolean().optional(),
    sourceName: z.string().optional(),
  })
  .passthrough();

const message = z
  .object({
    type: z.string(),
    userId: z.string().optional(),
    groupId: z.string().optional(),
    event: z.string().optional(),
    properties: z.record(z.string(), z.unknown()).optional(),
    traits: z.record(z.string(), z.any()).optional(),
    context: z
      .object({ traits: z.record(z.string(), z.any()).optional() })
      .passthrough()
      .optional(),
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
        secret: z.object({ accessToken: z.string().optional() }).passthrough().optional(),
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
