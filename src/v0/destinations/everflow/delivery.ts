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

// Only these known parameter names may appear in a 204 error; values include IDs and PII.
const attributionParams = [
  'transaction_id',
  'oid',
  'affid',
  'coupon_code',
  'aid',
  'email',
  'event_id',
  'adv_event_id',
] as const;

// Everflow answers a rejected conversion with a bodyless 204, which the framework would otherwise
// classify as success along with every other 2xx.
const statusOverrides: StatusOverrideMap = {
  204: ({ request }) => {
    const sent = attributionParams.filter((name) => request.params?.[name] != null);
    return abort(
      `Everflow rejected the conversion (status 204); attribution parameters sent: ${
        sent.length > 0 ? sent.join(', ') : 'none'
      }. Check that nid, oid and event IDs are valid and belong together. See Everflow Conversion Report → Show Rejected for the rejection reason.`,
    );
  },
};

export const everflowDelivery: DeliverySpec = {
  statusOverrides,
  failureReason: everflowFailureReason,
};
