import sha256 from 'sha256';
import {
  destination,
  authHeaderConstant,
  generateMetadata,
  missingAccountIdDestination,
  missingAudienceIdDestination,
  hashEnabledDestination,
  normalizationEnabledForAll,
  normalizationEnabledForOtherWorkspace,
  normalizationEnabledForWorkspace,
  buildRouterInput,
  buildRouterOutput,
  buildRouterError,
} from '../common';

const hashEnabledWorkspaceDestination = {
  ...hashEnabledDestination,
  WorkspaceID: 'default-workspaceId',
};

export const data = [
  {
    name: 'x_audience',
    id: 'router-test-1',
    description:
      'case with 2 record with no effective and expire at date with insert operations, 4 insert with 2 each having same effective and expire at and one delete and one failure event',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          input: [
            {
              destination,
              message: {
                type: 'record',
                action: 'delete',
                fields: { email: 'email1@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '1',
              },
              metadata: generateMetadata(1),
            },
            {
              destination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email2@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '2',
              },
              metadata: generateMetadata(2),
            },
            {
              destination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email3@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '3',
              },
              metadata: generateMetadata(3),
            },
            {
              destination,
              message: {
                type: 'record',
                action: 'update',
                fields: {
                  email: 'email4@abc.com',
                  expires_at: 'some date',
                  effective_at: 'some effective date',
                },
                channel: 'sources',
                context: {},
                recordId: '4',
              },
              metadata: generateMetadata(4),
            },
            {
              destination,
              message: {
                type: 'record',
                action: 'update',
                fields: {
                  email: 'email5@abc.com',
                  expires_at: 'some date',
                  effective_at: 'some effective date',
                },
                channel: 'sources',
                context: {},
                recordId: '5',
              },
              metadata: generateMetadata(5),
            },
            {
              destination,
              message: {
                type: 'identify',
                context: {},
                recordId: '1',
              },
              metadata: generateMetadata(6),
            },
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            {
              batched: true,
              batchedRequest: {
                version: '1',
                type: 'REST',
                method: 'POST',
                endpoint:
                  'https://ads-api.twitter.com/12/accounts/1234/custom_audiences/dummyId/users',
                headers: {
                  Authorization: authHeaderConstant,
                  'Content-Type': 'application/json',
                },
                params: {},
                body: {
                  JSON: {},
                  JSON_ARRAY: {
                    batch: JSON.stringify([
                      {
                        operation_type: 'Delete',
                        params: {
                          users: [
                            {
                              email: ['email1@abc.com'],
                            },
                          ],
                        },
                      },
                      {
                        operation_type: 'Update',
                        params: {
                          users: [
                            {
                              email: ['email2@abc.com'],
                            },
                            {
                              email: ['email3@abc.com'],
                            },
                          ],
                        },
                      },
                    ]),
                  },
                  XML: {},
                  FORM: {},
                },
                files: {},
              },
              destination,
              metadata: [generateMetadata(1), generateMetadata(2), generateMetadata(3)],
              statusCode: 200,
            },
            {
              batched: true,
              batchedRequest: {
                version: '1',
                type: 'REST',
                method: 'POST',
                endpoint:
                  'https://ads-api.twitter.com/12/accounts/1234/custom_audiences/dummyId/users',
                headers: {
                  Authorization: authHeaderConstant,
                  'Content-Type': 'application/json',
                },
                params: {},
                body: {
                  JSON: {},
                  JSON_ARRAY: {
                    batch: JSON.stringify([
                      {
                        operation_type: 'Update',
                        params: {
                          effective_at: 'some effective date',
                          expires_at: 'some date',
                          users: [
                            {
                              email: ['email4@abc.com'],
                            },
                            {
                              email: ['email5@abc.com'],
                            },
                          ],
                        },
                      },
                    ]),
                  },
                  XML: {},
                  FORM: {},
                },
                files: {},
              },
              destination,
              metadata: [generateMetadata(4), generateMetadata(5)],
              statusCode: 200,
            },
            {
              metadata: [generateMetadata(6)],
              destination,
              batched: false,
              statusCode: 400,
              error: '[X AUDIENCE]: identify is not supported',
              statTags: {
                errorCategory: 'dataValidation',
                destinationId: 'default-destinationId',
                errorType: 'instrumentation',
                destType: 'X_AUDIENCE',
                module: 'destination',
                implementation: 'native',
                workspaceId: 'default-workspaceId',
                feature: 'router',
              },
            },
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-2',
    description: 'every record fails with a configuration error when the account id is missing',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          input: [
            {
              destination: missingAccountIdDestination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email1@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '1',
              },
              metadata: generateMetadata(1),
            },
            {
              destination: missingAccountIdDestination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email2@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '2',
              },
              metadata: generateMetadata(2),
            },
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            {
              metadata: [generateMetadata(1)],
              destination: missingAccountIdDestination,
              batched: false,
              statusCode: 400,
              error: '[X AUDIENCE]: Account Id not found',
              statTags: {
                errorCategory: 'dataValidation',
                destinationId: 'default-destinationId',
                errorType: 'configuration',
                destType: 'X_AUDIENCE',
                module: 'destination',
                implementation: 'native',
                workspaceId: 'default-workspaceId',
                feature: 'router',
              },
            },
            {
              metadata: [generateMetadata(2)],
              destination: missingAccountIdDestination,
              batched: false,
              statusCode: 400,
              error: '[X AUDIENCE]: Account Id not found',
              statTags: {
                errorCategory: 'dataValidation',
                destinationId: 'default-destinationId',
                errorType: 'configuration',
                destType: 'X_AUDIENCE',
                module: 'destination',
                implementation: 'native',
                workspaceId: 'default-workspaceId',
                feature: 'router',
              },
            },
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-3',
    description: 'every record fails with a configuration error when the audience id is missing',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          input: [
            {
              destination: missingAudienceIdDestination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email1@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '1',
              },
              metadata: generateMetadata(1),
            },
            {
              destination: missingAudienceIdDestination,
              message: {
                type: 'record',
                action: 'insert',
                fields: { email: 'email2@abc.com' },
                channel: 'sources',
                context: {},
                recordId: '2',
              },
              metadata: generateMetadata(2),
            },
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            {
              metadata: [generateMetadata(1)],
              destination: missingAudienceIdDestination,
              batched: false,
              statusCode: 400,
              error: '[X AUDIENCE]: Audience Id not found',
              statTags: {
                errorCategory: 'dataValidation',
                destinationId: 'default-destinationId',
                errorType: 'configuration',
                destType: 'X_AUDIENCE',
                module: 'destination',
                implementation: 'native',
                workspaceId: 'default-workspaceId',
                feature: 'router',
              },
            },
            {
              metadata: [generateMetadata(2)],
              destination: missingAudienceIdDestination,
              batched: false,
              statusCode: 400,
              error: '[X AUDIENCE]: Audience Id not found',
              statTags: {
                errorCategory: 'dataValidation',
                destinationId: 'default-destinationId',
                errorType: 'configuration',
                destType: 'X_AUDIENCE',
                module: 'destination',
                implementation: 'native',
                workspaceId: 'default-workspaceId',
                feature: 'router',
              },
            },
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-4',
    description:
      'normalization on, hashing on: values are cleaned before hashing, and records with pre-hashed or no valid identifiers fail',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    envOverrides: normalizationEnabledForAll,
    input: {
      request: {
        body: {
          input: [
            buildRouterInput(
              1,
              {
                email: ' John@Example.COM , a@x.com,, not-an-email',
                phone_number: ' 15551234567 ',
                handle: '@Jack, Abc ',
                device_id: ' DD99CFF7-6186-4602-9DF2-ED3FD0B2D431 , Af3802A465767e36',
                twitter_id: ' 143567 , 121291606',
                partner_user_id: ' puid1 , puid2',
              },
              hashEnabledDestination,
            ),
            buildRouterInput(2, { email: ' B@X.com' }, hashEnabledDestination, 'delete'),
            buildRouterInput(3, { email: sha256('a@x.com') }, hashEnabledDestination),
            buildRouterInput(4, { email: 'not-an-email', twitter_id: ' ' }, hashEnabledDestination),
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            buildRouterOutput(
              [1, 2],
              [
                {
                  operation_type: 'Update',
                  params: {
                    users: [
                      {
                        email: [sha256('john@example.com'), sha256('a@x.com')],
                        phone_number: [sha256('15551234567')],
                        handle: [sha256('jack'), sha256('abc')],
                        device_id: [
                          sha256('dd99cff7-6186-4602-9df2-ed3fd0b2d431'),
                          sha256('Af3802A465767e36'),
                        ],
                        twitter_id: [sha256('143567'), sha256('121291606')],
                        partner_user_id: ['puid1', 'puid2'],
                      },
                    ],
                  },
                },
                { operation_type: 'Delete', params: { users: [{ email: [sha256('b@x.com')] }] } },
              ],
              hashEnabledDestination,
            ),
            buildRouterError(
              3,
              'Hashing is enabled but the value for field email appears to already be hashed. Either disable hashing or send unhashed data.',
              hashEnabledDestination,
            ),
            buildRouterError(
              4,
              '[X AUDIENCE]: No valid identifier after normalization',
              hashEnabledDestination,
            ),
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-5',
    description:
      'normalization on, hashing off: pre-hashed values are trimmed, and an unhashed value fails the record',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    envOverrides: normalizationEnabledForAll,
    input: {
      request: {
        body: {
          input: [
            buildRouterInput(
              1,
              { email: ` ${sha256('a@x.com')} , ${sha256('b@x.com')}`, partner_user_id: ' puid1 ' },
              destination,
            ),
            buildRouterInput(2, { email: 'a@x.com' }, destination),
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            buildRouterOutput(
              [1],
              [
                {
                  operation_type: 'Update',
                  params: {
                    users: [
                      { email: [sha256('a@x.com'), sha256('b@x.com')], partner_user_id: ['puid1'] },
                    ],
                  },
                },
              ],
              destination,
            ),
            buildRouterError(
              2,
              'Hashing is disabled but the value for field email appears to be unhashed. Either enable hashing or send pre-hashed data.',
              destination,
            ),
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-6',
    description: 'normalization enabled only for another workspace: values are hashed as sent',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    envOverrides: normalizationEnabledForOtherWorkspace,
    input: {
      request: {
        body: {
          input: [buildRouterInput(1, { email: ' A@x.com' }, hashEnabledDestination)],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            buildRouterOutput(
              [1],
              [{ operation_type: 'Update', params: { users: [{ email: [sha256(' A@x.com')] }] } }],
              hashEnabledDestination,
            ),
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-7',
    description:
      'normalization enabled for this workspace by ID: values are cleaned before hashing',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    envOverrides: normalizationEnabledForWorkspace,
    input: {
      request: {
        body: {
          input: [
            buildRouterInput(1, { email: ' A@x.com', handle: '@ Jack, @' }, hashEnabledDestination),
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            buildRouterOutput(
              [1],
              [
                {
                  operation_type: 'Update',
                  params: { users: [{ email: [sha256('a@x.com')], handle: [sha256('jack')] }] },
                },
              ],
              hashEnabledDestination,
            ),
          ],
        },
      },
    },
  },
  {
    name: 'x_audience',
    id: 'router-test-8',
    description: 'blank workspace ID in metadata: the destination workspace ID decides the rollout',
    feature: 'router',
    module: 'destination',
    version: 'v0',
    envOverrides: normalizationEnabledForWorkspace,
    input: {
      request: {
        body: {
          input: [
            {
              ...buildRouterInput(1, { email: ' A@x.com' }, hashEnabledWorkspaceDestination),
              metadata: { ...generateMetadata(1), workspaceId: '' },
            },
          ],
          destType: 'x_audience',
        },
        method: 'POST',
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: [
            {
              ...buildRouterOutput(
                [1],
                [{ operation_type: 'Update', params: { users: [{ email: [sha256('a@x.com')] }] } }],
                hashEnabledWorkspaceDestination,
              ),
              metadata: [{ ...generateMetadata(1), workspaceId: '' }],
            },
          ],
        },
      },
    },
  },
].map((tc) => ({
  ...tc,
  mockFns: (_) => {
    jest.mock('../../../../../src/v0/destinations/twitter_ads/util', () => ({
      ...jest.requireActual('../../../../../src/v0/destinations/twitter_ads/util'),
      getAuthHeaderForRequest: (_a, oauth) => {
        return {
          Authorization: authHeaderConstant.replace('validAccessToken', oauth.accessToken),
        };
      },
    }));
    jest.mock('../../../../../src/v0/destinations/x_audience/config', () => ({
      BASE_URL:
        'https://ads-api.twitter.com/12/accounts/:account_id/custom_audiences/:audience_id/users',
      MAX_PAYLOAD_SIZE_IN_BYTES: 40000,
      MAX_OPERATIONS: 2,
    }));
  },
}));
