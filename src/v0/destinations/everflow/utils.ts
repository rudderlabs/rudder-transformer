import { InstrumentationError, isDefinedNotNullNotEmpty } from '@rudderstack/integrations-lib';
import pickBy from 'lodash/pickBy';
import {
  constructPayload,
  getValueFromMessage,
  isAppleFamily,
  isAndroidFamily,
  toUnixTimestamp,
} from '../../util';
import mappingConfig from './data/EVERFLOWConfig.json';
import type { EverflowDestinationConfig, EverflowMessage } from './types';

type MappingEntry = {
  sourceKeys: string | string[];
  destKey: string;
  metadata?: Record<string, unknown>;
};

type EverflowMappingConfig = {
  standardMappings: MappingEntry[];
  advertiserIdPaths: string[];
  amountPaths: string | string[];
  currencyPath: string;
  timestampPaths: string | string[];
};

const EVERFLOW_MAPPING_CONFIG = mappingConfig as EverflowMappingConfig;

const DECIMAL_AMOUNT_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

const optionalValue = (message: EverflowMessage, paths: string | readonly string[]): unknown => {
  const value = getValueFromMessage(message, paths);
  return isDefinedNotNullNotEmpty(value) ? value : undefined;
};

const resolveAmount = (message: EverflowMessage): number | undefined => {
  const rawAmount = optionalValue(message, EVERFLOW_MAPPING_CONFIG.amountPaths);
  if (rawAmount === undefined) {
    return undefined;
  }

  const amount =
    typeof rawAmount === 'number' ||
    (typeof rawAmount === 'string' && DECIMAL_AMOUNT_PATTERN.test(rawAmount.trim()))
      ? Number(rawAmount)
      : NaN;
  if (!Number.isFinite(amount)) {
    throw new InstrumentationError('Everflow amount must be a valid decimal number.');
  }
  return amount;
};

// The first alias holding a number or a non-blank string wins, so a blank `aid` can't mask
// `advertiserId`; the account Advertiser ID is the fallback.
const resolveAdvertiserId = (
  message: EverflowMessage,
  accountAdvertiserId: EverflowDestinationConfig['advertiserId'],
): unknown => {
  for (const path of EVERFLOW_MAPPING_CONFIG.advertiserIdPaths) {
    const value = getValueFromMessage(message, path);
    if (typeof value === 'number') {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return accountAdvertiserId;
};

const resolveCurrency = (message: EverflowMessage): string | undefined => {
  const rawCurrency = optionalValue(message, EVERFLOW_MAPPING_CONFIG.currencyPath);
  if (typeof rawCurrency !== 'string') {
    return undefined;
  }
  const currency = rawCurrency.toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : undefined;
};

const resolveTimestamp = (message: EverflowMessage): number | undefined => {
  const rawTimestamp = optionalValue(message, EVERFLOW_MAPPING_CONFIG.timestampPaths);
  if (typeof rawTimestamp !== 'string' && typeof rawTimestamp !== 'number') {
    return undefined;
  }
  const seconds = toUnixTimestamp(rawTimestamp);
  return Number.isNaN(seconds) ? undefined : seconds;
};

const resolveMobileParams = (
  message: EverflowMessage,
  explicitAndroidId: unknown,
): Record<string, unknown> => {
  const deviceType = optionalValue(message, 'context.device.type');
  const appleDevice = isAppleFamily(deviceType);
  const androidDevice = isAndroidFamily(deviceType);
  if (!appleDevice && !androidDevice) {
    // `android_id` already carries any explicitly mapped value, so there is nothing to add.
    return {};
  }

  const advertisingId = optionalValue(message, 'context.device.advertisingId');
  if (appleDevice) {
    return { idfa: advertisingId };
  }
  return {
    google_aid: advertisingId,
    android_id: explicitAndroidId ?? optionalValue(message, 'context.device.id'),
  };
};

export const buildEverflowParams = (
  message: EverflowMessage,
  config: Pick<EverflowDestinationConfig, 'networkId' | 'verificationToken' | 'advertiserId'>,
): Record<string, unknown> => {
  const mappedParams = constructPayload(
    message,
    EVERFLOW_MAPPING_CONFIG.standardMappings,
  ) as Record<string, unknown>;
  // `constructPayload` keeps whitespace-only strings; a blank click ID is no click at all.
  if (typeof mappedParams.transaction_id === 'string' && !mappedParams.transaction_id.trim()) {
    delete mappedParams.transaction_id;
  }
  // Everflow already knows a click's advertiser and rejects (204) a click postback whose `aid`
  // doesn't match it, so `aid` is left off click postbacks, except with `coupon_code`, where Coupon
  // Code Based Attribution Priority needs it.
  const sendsAdvertiserId =
    mappedParams.transaction_id === undefined || mappedParams.coupon_code !== undefined;

  // `constructPayload` never emits empty values, so only the optional block below needs filtering.
  return {
    nid: config.networkId,
    ...mappedParams,
    ...pickBy(
      {
        verification_token: config.verificationToken,
        aid: sendsAdvertiserId ? resolveAdvertiserId(message, config.advertiserId) : undefined,
        amount: resolveAmount(message),
        currency: resolveCurrency(message),
        timestamp: resolveTimestamp(message),
        ...resolveMobileParams(message, mappedParams.android_id),
      },
      isDefinedNotNullNotEmpty,
    ),
  };
};
