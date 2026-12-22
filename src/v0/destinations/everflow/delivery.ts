import {
  abort,
  type DeliveryContext,
  type DeliverySpec,
  type StatusOverrideMap,
} from '../../../services/destination/destinationIntegration/destinationIntegration';

const everflowFailureReason = ({ response, status }: DeliveryContext): string => {
  let detail = '';
  if (typeof response === 'string') {
    detail = response.trim();
  } else if (Object.keys(response ?? {}).length > 0) {
    detail = JSON.stringify(response);
  }

  return (
    detail ||
    `Everflow rejected the conversion (status ${status}); no error detail returned. Check the Everflow conversion report.`
  );
};

// Only these known parameter names may appear in a 204 error; values include IDs and PII, so they
// are read to pick a hint but never written into it.
const routeParams = ['transaction_id', 'oid', 'affid', 'coupon_code', 'email'] as const;
const eventIdParams = ['event_id', 'adv_event_id'] as const;
const SHOW_REJECTED = 'See Everflow Conversion Report → Show Rejected for the exact reason.';

const isNumericId = (value: unknown): boolean =>
  (typeof value === 'number' && Number.isInteger(value)) ||
  (typeof value === 'string' && /^\d+$/.test(value.trim()));

// Everflow's 204 has no body, so the hints come from the request against its documented rules:
// an attribution route (click, offer + partner, coupon, or email + offer) and numeric event IDs.
export const everflowRejectionReason = (params: Record<string, unknown> = {}): string => {
  const has = (name: string) => params[name] != null && params[name] !== '';
  const hasRoute =
    has('transaction_id') ||
    (has('oid') && has('affid')) ||
    has('coupon_code') ||
    (has('email') && has('oid'));
  const hints: string[] = [];
  if (hasRoute) {
    hints.push(`Attribution sent: ${routeParams.filter(has).join(', ')}.`);
  } else {
    hints.push(
      'No attribution sent: add transaction_id (click ID), or oid and affid, or coupon_code.',
    );
  }
  for (const name of eventIdParams) {
    if (has(name) && !isNumericId(params[name])) {
      hints.push(`${name} must be a numeric Everflow event ID, not an event name.`);
    }
  }
  if (hasRoute && has('adv_event_id') && !has('transaction_id')) {
    hints.push(
      'adv_event_id without transaction_id also needs an advertiser ID, which RudderStack does not send; send it with a click or remove it.',
    );
  }
  if (hasRoute) {
    hints.push('Check that nid, oid and event IDs are valid and belong together.');
  }
  return ['Everflow rejected the conversion (status 204).', ...hints, SHOW_REJECTED].join(' ');
};

// Everflow answers a rejected conversion with a bodyless 204, which the framework would otherwise
// classify as success along with every other 2xx.
const statusOverrides: StatusOverrideMap = {
  204: ({ request }) => abort(everflowRejectionReason(request.params)),
};

export const everflowDelivery: DeliverySpec = {
  statusOverrides,
  failureReason: everflowFailureReason,
};
