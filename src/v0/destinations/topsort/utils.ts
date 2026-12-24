import { createHash } from 'crypto';
import {
  ConfigurationError,
  InstrumentationError,
  getHashFromArray,
} from '@rudderstack/integrations-lib';
import { constructPayload, isAndroidFamily, isAppleFamily } from '../../util';
import { FilteredEventsError } from '../../util/errorTypes';
import { ECOMM_EVENTS_WITH_PRODUCT_ARRAY } from './config';
import trackMapping from './data/TopsortTrackConfig.json';
import placementMapping from './data/TopsortPlacementConfig.json';
import itemMapping from './data/TopsortItemConfig.json';
import purchaseItemMapping from './data/TopSortPurchaseProductConfig.json';
import {
  TOPSORT_EVENT_TYPES,
  type TopsortDestinationConfig,
  type TopsortEvent,
  type TopsortEventType,
  type TopsortMessage,
} from './types';

// `constructPayload` returns null only for an empty mapping, which none of ours is; spreading
// widens that to a plain object without a cast.
const mapFields = (source: unknown, mapping: unknown[]): Record<string, unknown> => ({
  ...constructPayload(source, mapping),
});

const TOPSORT_EVENT_TYPE_SET = new Set<unknown>(TOPSORT_EVENT_TYPES);

const isTopsortEventType = (value: unknown): value is TopsortEventType =>
  TOPSORT_EVENT_TYPE_SET.has(value);

const getMappedEventType = (
  topsortEvents: TopsortDestinationConfig['topsortEvents'],
  event: string,
): TopsortEventType => {
  const eventName = event.toLowerCase();
  const mappedEventType: unknown = getHashFromArray(topsortEvents ?? [])[eventName];

  if (!mappedEventType) {
    throw new ConfigurationError(`Event '${eventName}' not found in Topsort event mappings`);
  }
  if (!isTopsortEventType(mappedEventType)) {
    throw new InstrumentationError(`Event not mapped: ${String(mappedEventType)}`);
  }
  return mappedEventType;
};

// Prefix for the event id telling which platform sent it (web, ios, android), so a marketplace can
// trace failing events back to their source. Read from fields RudderStack's SDKs set themselves;
// when the platform can't be told, the id stays the plain messageId.
const getPlatform = (message: TopsortMessage): string | undefined => {
  const { channel, context } = message as { channel?: unknown; context?: unknown };
  if (channel === 'web') return 'web';
  if (channel !== 'mobile') return undefined;

  const osName = (context as { os?: { name?: unknown } } | undefined)?.os?.name;
  if (isAndroidFamily(osName)) return 'android';
  if (isAppleFamily(osName)) return 'ios';
  return undefined;
};

const getEventId = (message: TopsortMessage): string => {
  const platform = getPlatform(message);
  return platform ? `${platform}-${message.messageId}` : message.messageId;
};

// Topsort needs an ID on every event and asks that it doesn't reveal the original user ID, so an
// event without an anonymousId carries a hash of its userId.
const getOpaqueUserId = ({ anonymousId, userId }: TopsortMessage): unknown => {
  if (anonymousId) return anonymousId;
  if (userId) return createHash('sha256').update(String(userId)).digest('hex');
  throw new InstrumentationError('Missing required value from ["anonymousId","userId"]');
};

// The products to fan out over, or undefined when the event maps a single product from its
// top-level properties.
const getProducts = ({ event, properties }: TopsortMessage): unknown[] | undefined => {
  const { products } = properties;
  return ECOMM_EVENTS_WITH_PRODUCT_ARRAY.has(event) &&
    Array.isArray(products) &&
    products.length > 0
    ? products
    : undefined;
};

/**
 * Turn one RudderStack message into the Topsort events it maps to.
 *
 * A purchase is always one event, carrying every product as an item. An impression or click
 * carrying a `products` array fans out to one event per product.
 */
export const buildTopsortEvents = (
  message: TopsortMessage,
  { topsortEvents }: TopsortDestinationConfig,
): TopsortEvent[] => {
  const type = getMappedEventType(topsortEvents, message.event);
  const basePayload: Record<string, unknown> = {
    ...mapFields(message, trackMapping),
    opaqueUserId: getOpaqueUserId(message),
  };
  const products = getProducts(message);
  const eventId = getEventId(message);

  if (type === 'purchases') {
    // Lines priced at zero are dropped. So are lines without a numeric price: Topsort rejects the
    // whole request for one (`UnitPrice ... failed on the 'required' tag`), and a non-numeric
    // price maps to NaN, which serializes as null and is rejected the same way.
    const purchasedProducts = products ?? [message];
    const mappedItems = purchasedProducts.map((product) => mapFields(product, purchaseItemMapping));
    const isPriced = ({ unitPrice }: Record<string, unknown>) =>
      typeof unitPrice === 'number' && !Number.isNaN(unitPrice);
    const items = mappedItems.filter((item) => isPriced(item) && item.unitPrice !== 0);
    // A purchase left with no lines can't be sent: Topsort rejects it (`no_purchase_items`). An
    // all-zero purchase is skipped, as a legitimately free order; a missing price is a data error.
    if (items.length === 0) {
      if (mappedItems.every(isPriced)) {
        throw new FilteredEventsError('Every purchase item has a zero unit price. Skipping event.');
      }
      throw new InstrumentationError('No purchase item has a numeric price');
    }
    return [{ type, event: { ...basePayload, items, id: eventId } }];
  }

  // Topsort rejects an impression or click carrying neither (`Entity ... failed on the
  // 'required_without' tag`): sponsored ones need the bid, organic ones the entity. Both come from
  // the message, so every event a message fans out to shares them.
  if (!basePayload.resolvedBidId && !basePayload.entity) {
    throw new InstrumentationError(
      'Impressions and clicks need properties.resolvedBidId (sponsored) or properties.entity (organic)',
    );
  }

  // Topsort rejects a placement without a `path` (`Placement.Path failed on the 'required' tag`),
  // and the placement itself is optional, so it is only sent when the page path is known. Mobile
  // events carry no `context.page.path`, so they go without one.
  const placementPayload = mapFields(message, placementMapping);
  const withPlacement = (source: unknown) =>
    placementPayload.path
      ? { placement: { ...placementPayload, ...mapFields(source, itemMapping) } }
      : {};

  if (!products) {
    return [{ type, event: { ...basePayload, ...withPlacement(message), id: eventId } }];
  }

  // Topsort dedupes on `id`, and the messageId alone would repeat across the fanned-out events,
  // so suffix it with the product's index: distinct per event, stable across retries.
  return products.map((product, index) => ({
    type,
    event: {
      ...basePayload,
      ...withPlacement(product),
      id: `${eventId}-${index}`,
    },
  }));
};
