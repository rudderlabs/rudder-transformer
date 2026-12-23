export const message = {
  channel: 'web',
  context: {
    app: {
      build: '1.0.0',
      name: 'RudderLabs JavaScript SDK',
      namespace: 'com.rudderlabs.javascript',
      version: '1.0.0',
    },
    library: { name: 'RudderLabs JavaScript SDK', version: '1.0.0' },
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/77.0.3865.90 Safari/537.36',
    locale: 'en-US',
    ip: '0.0.0.0',
    os: { name: '', version: '' },
    screen: { density: 2 },
  },
  messageId: '84e26acc-56a5-4835-8233-591137fca468',
  session_id: '3049dc4c-5a95-4ccd-a3e7-d74a7e411f22',
  originalTimestamp: '2019-10-14T09:03:17.562Z',
  anonymousId: 'anon_id',
  type: 'identify',
  traits: {
    email: 'cosmo@krammer.com',
    name: 'Cosmo Krammer',
    linkedinUrl: 'https://linkedin.com/cosmo-krammer',
    location: 'New York',
    emailOptOut: true,
    masterAvatarTypeCode: 10,
  },
  integrations: { All: true },
  sentAt: '2019-10-14T09:03:22.563Z',
};

const authenticatedConfig = {
  functionEnvironment: 'gen2',
  requireAuthentication: true,
  enableBatchInput: false,
  googleCloudFunctionUrl: 'https://rudderv2-123456789012.europe-west1.run.app',
};

// No key is stored: rudder-server mints the ID token through workload identity federation.
export const workloadIdentityDestination = {
  Config: {
    ...authenticatedConfig,
    authMethod: 'workloadIdentityFederation',
    workloadIdentityProjectNumber: '123456789012',
    workloadIdentityPoolId: 'rudderstack-pool',
    workloadIdentityProviderId: 'rudderstack-aws',
    workloadIdentityTargetServiceAccount: 'rudderstack@my-project.iam.gserviceaccount.com',
  },
};

export const serviceAccountKeyWithoutCredentialsDestination = {
  Config: { ...authenticatedConfig, authMethod: 'serviceAccountKey' },
};

export const missingCredentialsError =
  '[GCF]:: Service Account credentials are required if your function required authentication. Aborting';
