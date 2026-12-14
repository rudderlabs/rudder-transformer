import { testScenariosForV1API } from './business';
import { otherScenariosV1 } from './other';
import { secret1 } from '../maskedSecrets';

export const existingTestData = [
  {
    name: 'fb_custom_audience',
    description: 'successfully adding users to audience',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'successResponse',
          },
          params: {
            access_token: secret1,
          },
          userId: '',
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: [
                  'EMAIL',
                  'DOBM',
                  'DOBD',
                  'DOBY',
                  'PHONE',
                  'GEN',
                  'FI',
                  'MADID',
                  'ZIP',
                  'ST',
                  'COUNTRY',
                ],
                data: [
                  [
                    'shrouti@abc.com',
                    '2',
                    '13',
                    '2013',
                    '@09432457768',
                    'f',
                    'Ms.',
                    'ABC',
                    'ZIP ',
                    '123abc ',
                    'IN',
                  ],
                ],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 200,
        body: {
          output: {
            status: 200,
            message: 'Request Processed Successfully',
            destinationResponse: {
              audience_id: 'aud1',
              invalid_entry_samples: {},
              num_invalid_entries: 0,
              num_received: 4,
              session_id: '123',
            },
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user addition failed due to missing permission',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'POST',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'permissionMissingError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: [
                  'DOBM',
                  'DOBD',
                  'DOBY',
                  'PHONE',
                  'GEN',
                  'FI',
                  'MADID',
                  'ZIP',
                  'ST',
                  'COUNTRY',
                ],
                data: [
                  ['2', '13', '2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN'],
                ],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 294,
                message:
                  'Missing permission. Please make sure you have ads_management permission and the application is included in the allowlist',
                type: 'GraphMethodException',
              },
              status: 400,
            },
            message:
              'Missing permission. Please make sure you have ads_management permission and the application is included in the allowlist. Facebook responded with error code: 294',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user addition failed due to unavailable audience error',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'audienceUnavailableError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 1487301,
                message:
                  'Custom Audience Unavailable: The custom audience you are trying to use has not been shared with your ad account',
                type: 'GraphMethodException',
              },
              status: 400,
            },
            message:
              'Custom Audience Unavailable: The custom audience you are trying to use has not been shared with your ad account. Facebook responded with error code: 1487301',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user addition failed because the custom audience has been deleted',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'audienceDeletedError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 1487366,
                message: 'Custom Audience Has Been Deleted',
                type: 'GraphMethodException',
              },
              status: 400,
            },
            message:
              'Custom Audience Has Been Deleted. Facebook responded with error code: 1487366',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'Failed to update the custom audience for unknown reason',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'failedToUpdateAudienceError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 2650,
                message: 'Failed to update the custom audience',
                type: 'GraphMethodException',
              },
              status: 400,
            },
            message:
              'Failed to update the custom audience. Facebook responded with error code: 2650',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description:
      'Failed to update the custom audience as excessive number of parameters were passed in the request',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'parameterExceededError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 105,
                message: 'The number of parameters exceeded the maximum for this operation',
                type: 'GraphMethodException',
              },
              status: 400,
            },
            message:
              'The number of parameters exceeded the maximum for this operation. Facebook responded with error code: 105',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user update request is throttled due to too many calls to the ad account',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'tooManyCallsError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 429,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 80003,
                message: 'There have been too many calls to this ad-account.',
                type: 'GraphMethodException',
              },
              status: 429,
            },
            message:
              'There have been too many calls to this ad-account.. Facebook responded with error code: 80003',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'throttled',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 429,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user having permission issue while updating audience',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'code200PermissionError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 403,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 200,
                fbtrace_id: 'AFfWqjY-_y2Q92DsyJ4DQ6f',
                message: '(#200) The current user can not update audience 23861283180290489',
                type: 'OAuthException',
              },
              status: 403,
            },
            message:
              '(#200) The current user can not update audience 23861283180290489. Facebook responded with error code: 200',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 403,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user addition failed due expired access token error',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'accessTokenInvalidError',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 190,
                error_subcode: 463,
                fbtrace_id: 'A3b8C6PpI-kdIOwPwV4PANi',
                message:
                  'Error validating access token: Session has expired on Tuesday, 01-Aug-23 10:12:14 PDT. The current time is Sunday, 28-Jan-24 16:01:17 PST.',
                error_user_msg:
                  'Error validating access token: Session has expired on Tuesday, 01-Aug-23 10:12:14 PDT. The current time is Sunday, 28-Jan-24 16:01:17 PST.',
                type: 'OAuthException',
              },
              status: 400,
            },
            message:
              'Error validating access token: Session has expired on Tuesday, 01-Aug-23 10:12:14 PDT. The current time is Sunday, 28-Jan-24 16:01:17 PST.. Facebook responded with error code: 190 and sub-code: 463',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'dataValidation',
              errorType: 'configuration',
              meta: 'accessTokenExpired',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'User not accepted TOS for messaging API',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'messagingTOSNotAccepted',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 2655,
                fbtrace_id: 'fbtrace_id',
                message: '(#2655) Marketing Messaging TOS not accepted',
                type: 'OAuthException',
              },
              status: 400,
            },
            message:
              'Marketing Messaging TOS not accepted.. Facebook responded with error code: 2655',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'should abort when facebook responds with permission denied error code 10',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'audiencePermissionDenied',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 10,
                fbtrace_id: 'fbtrace_id',
                message:
                  'This audience is not eligible for marketing messages processing. Verify that the ad account and calling app are permitted to manage subscriber lists.',
                type: 'OAuthException',
              },
              status: 400,
            },
            message:
              'This audience is not eligible for marketing messages processing. Verify that the ad account and calling app are permitted to manage subscriber lists.. Facebook responded with error code: 10',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'network',
              errorType: 'aborted',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
  {
    name: 'fb_custom_audience',
    description: 'user deletion failed due expired access token error',
    feature: 'dataDelivery',
    module: 'destination',
    version: 'v0',
    input: {
      request: {
        body: {
          version: '1',
          type: 'REST',
          method: 'DELETE',
          endpoint: 'https://graph.facebook.com/v25.0/aud1/users',
          headers: {
            'test-dest-response-key': 'accessTokenInvalidError-2',
          },
          params: {
            access_token: secret1,
          },
          body: {
            JSON: {
              payload: {
                is_raw: true,
                data_source: {
                  sub_type: 'ANYTHING',
                },
                schema: ['DOBY', 'PHONE', 'GEN', 'FI', 'MADID', 'ZIP', 'ST', 'COUNTRY'],
                data: [['2013', '@09432457768', 'f', 'Ms.', 'ABC', 'ZIP ', '123abc ', 'IN']],
              },
            },
            XML: {},
            JSON_ARRAY: {},
            FORM: {},
          },
          files: {},
        },
      },
    },
    output: {
      response: {
        status: 400,
        body: {
          output: {
            destinationResponse: {
              error: {
                code: 190,
                fbtrace_id: 'AxFa_0JxfQ4sctzqEQisyeJ',
                message:
                  'The token has expired on Saturday, 23-Sep-23 23:29:14 PDT. The current time is Monday, 07-Apr-25 03:48:44 PDT.',
                type: 'OAuthException',
              },
              status: 400,
            },
            message:
              'The token has expired on Saturday, 23-Sep-23 23:29:14 PDT. The current time is Monday, 07-Apr-25 03:48:44 PDT.. Facebook responded with error code: 190',
            statTags: {
              destType: 'FB_CUSTOM_AUDIENCE',
              destinationId: 'Non-determininable',
              errorCategory: 'dataValidation',
              errorType: 'configuration',
              meta: 'accessTokenExpired',
              feature: 'dataDelivery',
              implementation: 'native',
              module: 'destination',
              workspaceId: 'Non-determininable',
            },
            status: 400,
          },
        },
      },
    },
  },
];

export const data = [...existingTestData, ...testScenariosForV1API, ...otherScenariosV1];
