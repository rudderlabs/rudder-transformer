const { getMappingConfig } = require('../../util');

const BASE_URL = 'https://onesignal.com/api/v1';
const BASE_URL_V2 = 'https://api.onesignal.com/apps/{{app_id}}/users';
const PARTNER_NAME = 'Rudderstack | Partner Integration';

const ENDPOINTS = {
  IDENTIFY: {
    endpoint: '/players',
  },
  TRACK: {
    endpoint: '/apps',
  },
  GROUP: {
    endpoint: '/apps',
  },
};

const ConfigCategory = {
  IDENTIFY: { name: 'OneSignalIdentifyConfig', endpoint: '/players' },
  IDENTIFY_V2: { name: 'OneSignalIdentifyConfigV2' },
  SUBSCRIPTION: { name: 'OneSignalSubscriptionConfig' },
};

const mappingConfig = getMappingConfig(ConfigCategory, __dirname);

// Used for User Model (V2)
const deviceTypesV2Enums = [
  'iOSPush',
  'Email',
  'SMS',
  'AndroidPush',
  'HuaweiPush',
  'FireOSPush',
  'WindowsPush',
  'macOSPush',
  'ChromeExtensionPush',
  'ChromePush',
  'SafariLegacyPush',
  'FirefoxPush',
  'SafariPush',
];

// V1 device types (numbers) and SDK device types (names) to User Model subscription types
const deviceTypeToV2Type = {
  0: 'iOSPush',
  1: 'AndroidPush',
  2: 'FireOSPush',
  4: 'ChromeExtensionPush',
  5: 'ChromePush',
  6: 'WindowsPush',
  7: 'SafariLegacyPush',
  8: 'FirefoxPush',
  9: 'macOSPush',
  11: 'Email',
  13: 'HuaweiPush',
  14: 'SMS',
  ios: 'iOSPush',
  android: 'AndroidPush',
  email: 'Email',
  sms: 'SMS',
};

module.exports = {
  BASE_URL,
  BASE_URL_V2,
  ENDPOINTS,
  ConfigCategory,
  mappingConfig,
  deviceTypesV2Enums,
  deviceTypeToV2Type,
  PARTNER_NAME,
};
