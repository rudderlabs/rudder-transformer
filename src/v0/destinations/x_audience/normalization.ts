import validator from 'validator';
import { InstrumentationError } from '@rudderstack/integrations-lib';
import {
  HashingType,
  processAudienceRecord,
  toAudienceFieldConfig,
} from '../../util/audienceUtils';
import { isDefinedAndNotNull } from '../../util';
import { isWorkspaceEnabledByEnv } from '../../../util/workspaceRollout';
import type { XAudienceFields, XAudienceUser } from './types';

const DESTINATION_TYPE = 'x_audience';
const NORMALIZATION_ROLLOUT_ENV = 'X_AUDIENCE_NORMALIZATION_ENABLED_WORKSPACE_IDS';

// iOS reports IDFAs as capitalised UUIDs
const UPPERCASE_UUID_REGEX = /^[\dA-F]{8}(?:-[\dA-F]{4}){3}-[\dA-F]{12}$/;

const isNotEmpty = (v: string) => v.length > 0;

// https://docs.x.com/x-ads-api/audiences (Custom Audiences User Data)
const X_FIELD_CONFIG = toAudienceFieldConfig({
  email: {
    hashingType: HashingType.SHA256,
    normalize: (v) => v.trim().toLowerCase(),
    validate: (v) => validator.isEmail(v),
  },
  // X's audience docs give no phone format, so only trim.
  phone_number: {
    hashingType: HashingType.SHA256,
    normalize: (v) => v.trim(),
    validate: isNotEmpty,
  },
  handle: {
    hashingType: HashingType.SHA256,
    normalize: (v) => v.trim().replace(/^@/, '').trim().toLowerCase(),
    validate: isNotEmpty,
  },
  // X wants IDFAs lowercased, and AdIDs and Android IDs in their original case.
  device_id: {
    hashingType: HashingType.SHA256,
    normalize: (v) => {
      const trimmed = v.trim();
      return UPPERCASE_UUID_REGEX.test(trimmed) ? trimmed.toLowerCase() : trimmed;
    },
    validate: isNotEmpty,
  },
  twitter_id: {
    hashingType: HashingType.SHA256,
    normalize: (v) => v.trim(),
    validate: isNotEmpty,
  },
  partner_user_id: {
    hashingType: HashingType.NONE,
    normalize: (v) => v.trim(),
    validate: isNotEmpty,
  },
});

export const isNormalizationEnabled = (workspaceId: string): boolean =>
  isWorkspaceEnabledByEnv(NORMALIZATION_ROLLOUT_ENV, workspaceId);

/**
 * Splits each comma-separated identifier field, then normalises, validates and
 * (when enableHash is on) hashes every value. Invalid values are dropped.
 */
export const getNormalizedUserDetails = (
  fields: XAudienceFields,
  enableHash: boolean | undefined,
  { workspaceId, destinationId }: { workspaceId: string; destinationId: string },
): XAudienceUser => {
  const destination = {
    workspaceId,
    id: destinationId,
    type: DESTINATION_TYPE,
    config: { isHashRequired: Boolean(enableHash) },
  };

  const user: XAudienceUser = {};
  Object.keys(X_FIELD_CONFIG).forEach((field) => {
    const raw = fields[field];
    if (!isDefinedAndNotNull(raw) || raw === '') {
      return;
    }
    const values = String(raw)
      .split(',')
      .map((v) => v.trim())
      .filter(isNotEmpty)
      .map(
        (value) =>
          processAudienceRecord({ [field]: value }, { fieldConfigs: X_FIELD_CONFIG, destination })[
            field
          ],
      )
      .filter(isDefinedAndNotNull);
    if (values.length > 0) {
      user[field] = values;
    }
  });

  if (Object.keys(user).length === 0) {
    throw new InstrumentationError('[X AUDIENCE]: No valid identifier after normalization');
  }
  return user;
};
