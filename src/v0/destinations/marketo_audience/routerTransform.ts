import {
  AbortedError,
  BaseError,
  ConfigurationError,
  InstrumentationError,
  PlatformError,
  RetryableError,
  ThrottledError,
} from '@rudderstack/integrations-lib';
import {
  ChunkBatchStrategy,
  DestinationIntegration,
  type TransformResult,
  type TransformedEvent,
} from '../../../services/destination/destinationIntegration/destinationIntegration';
import type { BatchStrategy } from '../../../services/destination/destinationIntegration/types';
import { generateErrorObject } from '../../util';
import logger from '../../../logger';
import { RecordAction } from '../../../types/rudderEvents';
import { getAuthToken } from '../marketo/util';
import {
  CONFLICTING_MEMBERSHIP,
  DESTINATION_TYPE,
  DUPLICATE_LEADS,
  LEAD_NOT_FOUND,
  LOOKUP_UNMATCHED,
  MAX_LEAD_IDS,
  MEMBERSHIP_ENDPOINT_PATH,
  PRESTAGE_FAILED,
  REMOVAL_UNCONFIRMED,
  ROW_NOT_PREPARED,
  TOKEN_RATE_LIMITED,
  TOKEN_REJECTED,
  TOKEN_UNAVAILABLE,
} from './config';
import { marketoAudienceDelivery } from './delivery';
import { lookupLeadsByEmail, type LookupOutcome } from './lookup';
import {
  MarketoAudienceRouterRequestSchema,
  type MarketoAudiencePayload,
  type MarketoAudienceRouterRequest,
} from './types';
import {
  asRecord,
  authCache,
  baseUrl,
  isNodeTransportMessage,
  readListId,
  resolveIdentifier,
} from './utils';

type Operation = 'add' | 'remove';

// A row through the pre-stage. An `email` row becomes a `lead` row, or a failed one, once the
// lookup answers; transformEvent only ever sees `lead` and `failed`. `copy` counts earlier rows of
// this call with the same list, lead and operation.
type PreparedRow =
  | { kind: 'failed'; error: Error }
  | { kind: 'lead'; listId: string; operation: Operation; leadId: number; copy: number }
  | { kind: 'email'; listId: string; operation: Operation; email: string };

type PendingRow = Exclude<PreparedRow, { kind: 'failed' }>;

const failed = (error: Error): PreparedRow => ({ kind: 'failed', error });

// The schema-typed input has no `metadata`; jobId is the only metadata field this reads.
const jobIdOf = (input: MarketoAudienceRouterRequest): number | undefined =>
  (input as { metadata?: { jobId?: number } }).metadata?.jobId;

// Stack frames only: the message can carry emails or Marketo text, which must never be logged.
// V8 starts the stack with `${name}: ${message}`, so the message's own lines are skipped first: a
// later message line can itself look like a frame.
function stackFrames(error: unknown): string {
  if (!(error instanceof Error) || !error.stack) {
    return '';
  }
  return error.stack
    .split('\n')
    .slice(error.message.split('\n').length)
    .filter((line) => /^\s+at /.test(line))
    .join('\n');
}

// The shared getAuthToken throws with Marketo's own message text, and attaches the identity
// response, which holds the access token when Marketo answers `expires_in: 0`. Rows get a fixed
// reason per class instead. A transport failure arrives as a synthetic 400 and retries.
function tokenError(error: unknown): Error {
  const status = error instanceof BaseError ? error.status : undefined;
  if (status === 429) {
    return new ThrottledError(TOKEN_RATE_LIMITED);
  }
  // Typed as a string in integrations-lib; getAuthToken stores the processed `{ response, status }`.
  const sent = error instanceof BaseError ? asRecord(error.destinationResponse) : null;
  const transport = isNodeTransportMessage(sent?.response);
  if (status === undefined || status >= 500 || transport) {
    return new RetryableError(TOKEN_UNAVAILABLE);
  }
  return new AbortedError(TOKEN_REJECTED, status);
}

function prepareRow(input: MarketoAudienceRouterRequest): PreparedRow {
  const list = readListId(input.connection);
  if (!list.ok) {
    return failed(new ConfigurationError(list.message));
  }
  const operation = input.message.action === RecordAction.DELETE ? 'remove' : 'add';
  const identifier = resolveIdentifier(input.message.identifiers);
  if (identifier.kind === 'error') {
    return failed(new InstrumentationError(identifier.message));
  }
  if (identifier.kind === 'id') {
    return { kind: 'lead', listId: list.listId, operation, leadId: identifier.leadId, copy: 0 };
  }
  return { kind: 'email', listId: list.listId, operation, email: identifier.email };
}

function applyLookup(
  row: Extract<PreparedRow, { kind: 'email' }>,
  outcome: LookupOutcome | undefined,
): PreparedRow {
  if (!outcome) {
    return failed(new RetryableError(LOOKUP_UNMATCHED));
  }
  switch (outcome.kind) {
    case 'found':
      return {
        kind: 'lead',
        listId: row.listId,
        operation: row.operation,
        leadId: outcome.leadId,
        copy: 0,
      };
    case 'missing':
      // Leads are never created. A missing removal cannot be confirmed as already absent.
      return failed(
        new InstrumentationError(row.operation === 'add' ? LEAD_NOT_FOUND : REMOVAL_UNCONFIRMED),
      );
    case 'duplicate':
      return failed(new InstrumentationError(DUPLICATE_LEADS));
    default:
      return failed(outcome.error);
  }
}

class MarketoAudienceIntegration extends DestinationIntegration<
  MarketoAudiencePayload,
  typeof MarketoAudienceRouterRequestSchema
> {
  static readonly delivery = marketoAudienceDelivery;

  // Filled by transformEvents before super.transformEvents reads it, keyed by the input object
  // the framework passes to both. The framework builds one instance per destination group, so
  // these fields never cross requests.
  private rows = new Map<MarketoAudienceRouterRequest, PreparedRow>();

  private token = '';

  // `Cache` does not store a failed fetch, so the pending request is held here: a bad credential
  // costs one identity call per router request, not one per row.
  private tokenRequest?: Promise<unknown>;

  // Operations and still-deliverable jobs per list and lead, from every transformEvents call on this
  // instance. The framework transforms the batchable rows first and then each dontBatch row in a
  // call of its own, so an add and a remove of one lead can arrive in different calls.
  private seenLeads = new Map<string, { operations: Set<Operation>; jobIds: number[] }>();

  // Jobs from earlier calls that a row of this call conflicts with.
  private earlierConflicts: number[] = [];

  // Every row of one call belongs to this.destination: the transformer groups router input by
  // destination ID before the framework runs. Connections differ per row, so each row reads its
  // own (`this.connection` is only the first row's).
  async transformEvents(
    inputs: MarketoAudienceRouterRequest[],
    reqMetadata?: NonNullable<unknown>,
  ): Promise<TransformResult<MarketoAudiencePayload>> {
    this.rows = new Map();
    this.earlierConflicts = [];
    try {
      await this.prepareRows(inputs);
    } catch (error) {
      // Expected failures are already typed on their own rows. Anything that still escapes would
      // fail the whole destination group with an untyped error, so it lands on each row instead,
      // and this log is what records the bug.
      logger.error('Marketo Audience pre-stage failed', {
        destType: DESTINATION_TYPE.toUpperCase(),
        destinationId: this.destination.ID,
        workspaceId: this.destination.WorkspaceID,
        errorName: error instanceof Error ? error.name : typeof error,
        stack: stackFrames(error),
      });
      const unexpected = new RetryableError(PRESTAGE_FAILED);
      inputs
        .filter((input) => this.rows.get(input)?.kind !== 'failed')
        .forEach((input) => this.rows.set(input, failed(unexpected)));
    }
    const result = await super.transformEvents(inputs, reqMetadata);
    // The framework drops a failed job from every success payload before it builds requests, so an
    // earlier job failed here never reaches Marketo.
    const conflict = generateErrorObject(new InstrumentationError(CONFLICTING_MEMBERSHIP));
    this.earlierConflicts.forEach((jobId) =>
      result.errorPayloads.push({
        error: conflict.message,
        statusCode: conflict.status,
        statTags: conflict.statTags,
        jobId,
      }),
    );
    return result;
  }

  transformEvent(input: MarketoAudienceRouterRequest): TransformedEvent<MarketoAudiencePayload> {
    const row = this.rows.get(input);
    if (row?.kind === 'failed') {
      throw row.error;
    }
    if (row?.kind !== 'lead') {
      throw new PlatformError(ROW_NOT_PREPARED);
    }
    return {
      body: { id: row.leadId },
      endpoint: `${baseUrl(this.destination.Config.accountId)}/rest/v1/lists/${row.listId}/leads.json`,
      endpointPath: MEMBERSHIP_ENDPOINT_PATH,
      method: row.operation === 'remove' ? 'DELETE' : 'POST',
      // Set at transform time: the proxy re-sends the stored headers and `prepareRequest` cannot
      // fetch a token. secretPaths.json masks it in Live Events.
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      // Verdicts are positional, so a request may carry each lead ID once: the n-th copy of a lead
      // goes to the n-th request. How Marketo answers a repeated ID is unverified.
      internalGroupKey: String(row.copy),
    };
  }

  // Endpoint (list ID) and method (add or remove) are already part of the grouping key, so one
  // request never mixes lists or operations.
  getBatchStrategy(): BatchStrategy<MarketoAudiencePayload> {
    return new ChunkBatchStrategy<MarketoAudiencePayload>({
      maxItems: MAX_LEAD_IDS,
      wrapBody: (bodies) => ({ input: bodies }),
    });
  }

  getInputSchema() {
    return MarketoAudienceRouterRequestSchema;
  }

  private async prepareRows(inputs: MarketoAudienceRouterRequest[]) {
    this.rows = new Map(inputs.map((input) => [input, prepareRow(input)]));
    const pending = [...this.rows].filter(
      (entry): entry is [MarketoAudienceRouterRequest, PendingRow] => entry[1].kind !== 'failed',
    );
    if (pending.length > 0) {
      const token = await this.fetchToken();
      if (token instanceof Error) {
        pending.forEach(([input]) => this.rows.set(input, failed(token)));
      } else {
        this.token = token;
        await this.resolveEmails(pending);
        this.failConflicts();
        this.numberCopies();
      }
    }
  }

  private async fetchToken(): Promise<string | Error> {
    const { ID, WorkspaceID, Config } = this.destination;
    // The framework calls transformEvents again on this instance for each dontBatch row. By then a
    // 601/602 may have evicted the cached token, or another request cached a newer one, so those
    // calls take the cached token or fetch one. A failed fetch leaves no token here and the
    // rejected request in place, so the later rows fail with its error without another call.
    if (this.token && (await authCache.get(ID)) !== this.token) {
      this.token = '';
      this.tokenRequest = undefined;
    }
    this.tokenRequest ??= getAuthToken(
      authCache,
      { ...Config, ID }, // ID is the cache key: must not be overridden by Config
      { destinationId: ID, workspaceId: WorkspaceID },
    );
    try {
      const token = await this.tokenRequest;
      return typeof token === 'string' && token !== ''
        ? token
        : new RetryableError(TOKEN_UNAVAILABLE);
    } catch (error) {
      return tokenError(error);
    }
  }

  private async resolveEmails(pending: [MarketoAudienceRouterRequest, PendingRow][]) {
    const emailRows = pending.filter(
      (entry): entry is [MarketoAudienceRouterRequest, Extract<PendingRow, { kind: 'email' }>] =>
        entry[1].kind === 'email',
    );
    if (emailRows.length === 0) {
      return;
    }
    const { ID, WorkspaceID, Config } = this.destination;
    const outcomes = await lookupLeadsByEmail({
      accountId: Config.accountId,
      token: this.token,
      destinationId: ID,
      workspaceId: WorkspaceID,
      emails: emailRows.map(([, row]) => row.email),
    });
    emailRows.forEach(([input, row]) =>
      this.rows.set(input, applyLookup(row, outcomes.get(row.email))),
    );
  }

  // An add and a remove of one lead on one list cannot both be right, and sending both would leave
  // the membership to request order. Every row involved fails instead, including rows from earlier
  // calls on this instance.
  private failConflicts() {
    const byLead = new Map<
      string,
      { inputs: MarketoAudienceRouterRequest[]; ops: Set<Operation> }
    >();
    this.rows.forEach((row, input) => {
      if (row.kind === 'lead') {
        const key = `${row.listId}:${row.leadId}`;
        const lead = byLead.get(key) ?? { inputs: [], ops: new Set<Operation>() };
        lead.inputs.push(input);
        lead.ops.add(row.operation);
        byLead.set(key, lead);
      }
    });
    byLead.forEach(({ inputs, ops }, key) => {
      const seen = this.seenLeads.get(key);
      const operations = new Set([...ops, ...(seen?.operations ?? [])]);
      if (operations.size > 1) {
        inputs.forEach((input) =>
          this.rows.set(input, failed(new InstrumentationError(CONFLICTING_MEMBERSHIP))),
        );
        this.earlierConflicts.push(...(seen?.jobIds ?? []));
        this.seenLeads.set(key, { operations, jobIds: [] });
        return;
      }
      const jobIds = inputs.map(jobIdOf).filter((jobId): jobId is number => jobId !== undefined);
      this.seenLeads.set(key, { operations, jobIds: [...(seen?.jobIds ?? []), ...jobIds] });
    });
  }

  // Two rows can name one lead: the same lead ID twice, a lead ID and an email that resolves to it,
  // or the same email twice. Each copy after the first is numbered so it batches separately.
  private numberCopies() {
    const seen = new Map<string, number>();
    this.rows.forEach((row, input) => {
      if (row.kind === 'lead') {
        const key = `${row.listId}:${row.leadId}:${row.operation}`;
        const copy = seen.get(key) ?? 0;
        seen.set(key, copy + 1);
        this.rows.set(input, { ...row, copy });
      }
    });
  }
}

export const Integration = MarketoAudienceIntegration;
