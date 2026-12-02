import sha256 from 'sha256';
import { EventTesterService } from '../eventTester';
import { NativeIntegrationDestinationService } from '../../destination/nativeIntegration';
import { sendToDestination, userTransformHandler } from '../../../routerUtils';
import { FetchHandler } from '../../../helpers/fetchHandlers';
import { ServiceSelector } from '../../../helpers/serviceSelector';
import type { DestinationService } from '../../../interfaces/DestinationService';
import { ACCOUNT_DEFINITION_NAMES } from '../../../v0/destinations/custom_audience/constants';
import {
  connection as customAudienceConnection,
  destination as customAudienceDestination,
} from '../../../../test/integrations/destinations/custom_audience/common';

jest.mock('../../../routerUtils', () => ({
  ...jest.requireActual('../../../routerUtils'),
  sendToDestination: jest.fn(),
  userTransformHandler: jest.fn(),
}));

const mockUserTransformHandler = userTransformHandler as jest.Mock;
const mockSendToDestination = jest.mocked(sendToDestination);

const deliveredMessage =
  'Delivered by the destination during transformation; no request left to send';

const sampleOutput = {
  version: '1',
  type: 'REST',
  method: 'POST',
  endpoint: 'https://api.example.com/x',
  headers: {},
  params: {},
  body: { JSON: { a: 1 }, JSON_ARRAY: {}, XML: {}, FORM: {} },
  files: {},
};

const buildV1Event = (overrides: Record<string, unknown> = {}) => ({
  message: { type: 'record' },
  destination: { workspaceId: 'ws-1', destinationDefinition: {} },
  connection: {},
  stage: { user_transform: false, dest_transform: false, send_to_destination: false },
  libraries: [],
  ...overrides,
});

type DestTransformSpyService = {
  runDestTransform: (options: {
    version: string;
    dest: string;
    events: unknown[];
    isPreview: boolean;
  }) => Promise<Array<{ payload: unknown } | { error: string }>>;
};

describe('EventTesterService.transformDestination', () => {
  it('preserves lower-camel deliveryAccount while retaining existing key conversion', () => {
    const destination = (
      EventTesterService as unknown as {
        transformDestination: (input: Record<string, unknown>) => Record<string, unknown>;
      }
    ).transformDestination({
      id: 'dest-id',
      workspaceId: 'workspace-id',
      revisionId: 'revision-id',
      destinationDefinition: { id: 'definition-id', name: 'TEST' },
      deliveryAccount: { secret: { token: 'secret' } },
      deleteAccount: { id: 'delete-account' },
      hasDynamicConfig: true,
      version: 2,
    });

    expect(destination).toEqual({
      ID: 'dest-id',
      WorkspaceID: 'workspace-id',
      RevisionId: 'revision-id',
      DestinationDefinition: { ID: 'definition-id', Name: 'TEST' },
      deliveryAccount: { secret: { token: 'secret' } },
      DeleteAccount: { id: 'delete-account' },
      HasDynamicConfig: true,
      version: 2,
    });
    expect(destination).not.toHaveProperty('DeliveryAccount');
  });
});

describe('EventTesterService.testEvent', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('throws when events is not an array', async () => {
    await expect(EventTesterService.testEvent(null, 'v0', 'custom_audience')).rejects.toThrow(
      'events array is required in payload',
    );
  });

  it('returns dest_transformed_payload when only dest_transform is enabled', async () => {
    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([{ payload: sampleOutput }]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: false, dest_transform: true, send_to_destination: false },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([{ dest_transformed_payload: [sampleOutput] }]);
  });

  it.each([false, true])(
    'shows a request-free 299 with send_to_destination=%s without sending it',
    async (sendToDestinationEnabled) => {
      jest
        .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
        .mockResolvedValue([
          {
            metadata: [],
            destination: customAudienceDestination,
            batched: false,
            statusCode: 299,
          },
        ]);

      const result = await EventTesterService.testEvent(
        [
          buildV1Event({
            stage: {
              user_transform: false,
              dest_transform: true,
              send_to_destination: sendToDestinationEnabled,
            },
          }),
        ],
        'v0',
        'custom_audience',
      );

      expect(result).toEqual([
        {
          dest_transformed_payload: { statusCode: 299, message: deliveredMessage },
          ...(sendToDestinationEnabled && {
            destination_response: deliveredMessage,
            destination_response_status: 299,
          }),
        },
      ]);
      expect(mockSendToDestination).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: 'false',
      stage: { user_transform: false, dest_transform: true, send_to_destination: false },
    },
    { name: 'omitted', stage: { user_transform: false, dest_transform: true } },
  ])(
    'previews a Client Credentials account when send_to_destination is $name',
    async ({ stage }) => {
      const result = await EventTesterService.testEvent(
        [
          buildV1Event({
            message: {
              type: 'record',
              action: 'insert',
              identifiers: { email: sha256('a@b.com') },
            },
            destination: {
              id: 'dest-1',
              workspaceId: 'ws-1',
              destinationDefinition: { name: 'CUSTOM_AUDIENCE' },
              config: customAudienceDestination.Config,
              deliveryAccount: {
                accountDefinitionName: ACCOUNT_DEFINITION_NAMES.CLIENT_CREDENTIALS,
                options: {},
                secret: {},
              },
            },
            connection: customAudienceConnection,
            stage,
          }),
        ],
        'v0',
        'custom_audience',
      );

      expect(result).toEqual([
        {
          dest_transformed_payload: [
            expect.objectContaining({
              headers: expect.objectContaining({ Authorization: 'Bearer ********' }),
            }),
          ],
        },
      ]);
    },
  );

  it('aborts dest_transform when user_transform fails', async () => {
    jest
      .spyOn(
        EventTesterService as unknown as {
          runUserTransform: (events: unknown[], libraries: unknown[]) => Promise<unknown[]>;
        },
        'runUserTransform',
      )
      .mockResolvedValue([{ error: 'transform compilation error' }]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: true, dest_transform: true, send_to_destination: false },
          destination: {
            workspaceId: 'ws-1',
            destinationDefinition: {},
            transformations: [{ versionId: 'v1' }],
          },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([
      {
        user_transformed_payload: { error: 'transform compilation error' },
        dest_transformed_payload: {
          error: 'error encountered in user_transformation stage. Aborting.',
        },
      },
    ]);
  });

  it('runs full pipeline: user_transform → dest_transform → send_to_destination', async () => {
    jest
      .spyOn(
        EventTesterService as unknown as {
          runUserTransform: (events: unknown[], libraries: unknown[]) => Promise<unknown[]>;
        },
        'runUserTransform',
      )
      .mockResolvedValue([{ message: { type: 'record', transformed: true } }]);

    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([{ payload: sampleOutput }]);

    jest
      .spyOn(
        EventTesterService as unknown as {
          sendPayloadsToDestination: (
            destination: string,
            transformedPayloads: unknown[],
          ) => Promise<{ responses: unknown[]; statuses: number[] }>;
        },
        'sendPayloadsToDestination',
      )
      .mockResolvedValue({ responses: ['ok'], statuses: [200] });

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: true, dest_transform: true, send_to_destination: true },
          destination: {
            workspaceId: 'ws-1',
            destinationDefinition: {},
            transformations: [{ versionId: 'v1' }],
          },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([
      {
        user_transformed_payload: { type: 'record', transformed: true },
        dest_transformed_payload: [sampleOutput],
        destination_response: ['ok'],
        destination_response_status: [200],
      },
    ]);
  });

  it('aborts send_to_destination when dest_transform fails', async () => {
    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([{ error: 'batch transform failed' }]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: false, dest_transform: true, send_to_destination: true },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([
      {
        dest_transformed_payload: { error: 'batch transform failed' },
        destination_response: {
          error: 'error encountered in dest_transformation stage. Aborting.',
        },
      },
    ]);
  });
});

describe('EventTesterService.testEventV2', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it.each([false, true])(
    'shows a request-free 299 with send_to_destination=%s without sending it',
    async (sendToDestinationEnabled) => {
      jest
        .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
        .mockResolvedValue([
          {
            metadata: [],
            destination: customAudienceDestination,
            batched: false,
            statusCode: 299,
          },
        ]);

      const result = await EventTesterService.testEventV2(
        {
          events: [{ type: 'record' }],
          destination: { workspaceId: 'ws-1', destinationDefinition: {} },
          stage: { dest_transform: true, send_to_destination: sendToDestinationEnabled },
        },
        'v0',
        'custom_audience',
      );

      expect(result).toEqual({
        dest_transform_output: [
          {
            dest_transformed_payload: { statusCode: 299, message: deliveredMessage },
            ...(sendToDestinationEnabled && {
              destination_response: deliveredMessage,
              destination_response_status: 299,
            }),
          },
        ],
      });
      expect(mockSendToDestination).not.toHaveBeenCalled();
    },
  );

  it('sends a request-bearing 299 beside a delivered entry without resending the latter', async () => {
    jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          metadata: [],
          destination: customAudienceDestination,
          batched: false,
          statusCode: 299,
        },
        {
          batchedRequest: sampleOutput,
          metadata: [],
          destination: customAudienceDestination,
          batched: false,
          statusCode: 299,
        },
      ]);
    mockSendToDestination.mockResolvedValue({
      headers: { 'content-type': 'application/json' },
      response: 'ok',
      status: 200,
    });

    const result = await EventTesterService.testEventV2(
      {
        events: [{ type: 'record' }, { type: 'record' }],
        destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        stage: { dest_transform: true, send_to_destination: true },
      },
      'v0',
      'custom_audience',
    );

    expect(result).toEqual({
      dest_transform_output: [
        {
          dest_transformed_payload: { statusCode: 299, message: deliveredMessage },
          destination_response: deliveredMessage,
          destination_response_status: 299,
        },
        {
          dest_transformed_payload: sampleOutput,
          destination_response: 'ok',
          destination_response_status: 200,
        },
      ],
    });
    expect(mockSendToDestination).toHaveBeenCalledTimes(1);
    expect(mockSendToDestination).toHaveBeenCalledWith('custom_audience', sampleOutput);
  });

  it('runs user transform per event and forwards only successful events into batch dest transform', async () => {
    const runUserTransformSpy = jest
      .spyOn(
        EventTesterService as unknown as {
          runUserTransform: (events: unknown[], libraries: unknown[]) => Promise<unknown[]>;
        },
        'runUserTransform',
      )
      .mockResolvedValue([
        { message: { type: 'record', id: 'ok-1' } },
        { error: 'user transform failed' },
        { message: { type: 'record', id: 'ok-2' } },
      ]);

    const runDestTransformSpy = jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([{ payload: sampleOutput }]);

    const result = await EventTesterService.testEventV2(
      {
        events: [{ type: 'record' }, { type: 'record' }, { type: 'record' }],
        destination: {
          workspaceId: 'ws-1',
          destinationDefinition: {},
          transformations: [{ versionId: 'transform-1' }],
        },
        connection: {},
        stage: { user_transform: true, dest_transform: true, send_to_destination: false },
        libraries: [{ versionId: 'lib-1' }],
      },
      'v0',
      'custom_audience',
    );

    expect(runUserTransformSpy).toHaveBeenCalledTimes(1);
    expect(runDestTransformSpy).toHaveBeenCalledWith({
      version: 'v0',
      dest: 'custom_audience',
      events: expect.arrayContaining([
        expect.objectContaining({ message: { type: 'record', id: 'ok-1' } }),
        expect.objectContaining({ message: { type: 'record', id: 'ok-2' } }),
      ]),
      isPreview: true,
    });
    expect(runDestTransformSpy.mock.calls[0][0].events).toHaveLength(2);
    expect(result).toEqual({
      user_transformed_payload: [
        { type: 'record', id: 'ok-1' },
        { error: 'user transform failed' },
        { type: 'record', id: 'ok-2' },
      ],
      dest_transform_output: [{ dest_transformed_payload: sampleOutput }],
    });
  });

  it.each([
    {
      name: 'Preview',
      stage: { user_transform: false, dest_transform: true, send_to_destination: false },
      isPreview: true,
    },
    {
      name: 'Preview with send flag omitted',
      stage: { user_transform: false, dest_transform: true },
      isPreview: true,
    },
    {
      name: 'Send',
      stage: { user_transform: false, dest_transform: true, send_to_destination: true },
      isPreview: false,
    },
  ])('sets isPreview correctly for $name', async ({ stage, isPreview }) => {
    jest
      .spyOn(
        EventTesterService as unknown as {
          sendPayloadsToDestination: (
            destination: string,
            transformedPayloads: unknown[],
          ) => Promise<{ responses: unknown[]; statuses: number[] }>;
        },
        'sendPayloadsToDestination',
      )
      .mockResolvedValue({ responses: ['ok'], statuses: [200] });
    const doRouterSpy = jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          batchedRequest: sampleOutput,
          metadata: [{}] as any,
          destination: {} as any,
          batched: false,
          statusCode: 200,
        },
      ]);
    const payload = {
      events: [{ type: 'record' }],
      destination: { workspaceId: 'ws-1', destinationDefinition: {} },
      stage,
    };
    await EventTesterService.testEventV2(payload, 'v0', 'custom_audience');

    expect(doRouterSpy).toHaveBeenCalledTimes(1);
    const [{ metadata }] = doRouterSpy.mock.calls[0][0];
    if (isPreview) expect(metadata).toHaveProperty('isPreview', true);
    else expect(metadata).not.toHaveProperty('isPreview');
  });

  it('previews native HTTP v2 batches without a connection', async () => {
    const result = await EventTesterService.testEventV2(
      {
        events: [
          { type: 'track', id: 'a' },
          { type: 'track', id: 'b' },
        ],
        destination: {
          id: 'http-preview',
          name: 'HTTP',
          workspaceId: 'ws-http-preview',
          version: 2,
          enabled: true,
          transformations: [],
          destinationDefinition: { id: 'http', name: 'HTTP', displayName: 'HTTP', config: {} },
          config: {
            apiUrl: 'https://example.org/events',
            method: 'POST',
            maxBatchSize: 100,
            requestBodyTemplate: '{ "items": [$$.events.{ "id": id }] }',
          },
        },
        stage: { dest_transform: true },
      },
      'v0',
      'http',
    );
    expect(result.dest_transform_output).toHaveLength(1);
    const transformed = result.dest_transform_output[0].dest_transformed_payload as {
      body: { JSON_ARRAY: { batch: string } };
      endpoint: string;
    };
    expect(transformed.endpoint).toBe('https://example.org/events');
    expect(JSON.parse(transformed.body.JSON_ARRAY.batch)).toEqual({
      items: [{ id: 'a' }, { id: 'b' }],
    });
  });

  it('maps destination responses/statuses 1:1 to batched transformed payloads', async () => {
    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([
        { payload: sampleOutput },
        { payload: { ...sampleOutput, endpoint: 'https://api.example.com/y' } },
      ]);

    jest
      .spyOn(
        EventTesterService as unknown as {
          sendPayloadsToDestination: (
            destination: string,
            transformedPayloads: unknown[],
          ) => Promise<{ responses: unknown[]; statuses: number[] }>;
        },
        'sendPayloadsToDestination',
      )
      .mockResolvedValue({ responses: ['ok-1', 'ok-2'], statuses: [200, 202] });

    const result = await EventTesterService.testEventV2(
      {
        events: [{ type: 'record' }, { type: 'record' }],
        destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        connection: {},
        stage: { user_transform: false, dest_transform: true, send_to_destination: true },
        libraries: [],
      },
      'v0',
      'custom_audience',
    );

    expect(result).toEqual({
      dest_transform_output: [
        {
          dest_transformed_payload: sampleOutput,
          destination_response: 'ok-1',
          destination_response_status: 200,
        },
        {
          dest_transformed_payload: { ...sampleOutput, endpoint: 'https://api.example.com/y' },
          destination_response: 'ok-2',
          destination_response_status: 202,
        },
      ],
    });
  });

  it('returns error and aborts send when dest transform fails', async () => {
    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([{ error: 'template evaluation failed' }]);

    const result = await EventTesterService.testEventV2(
      {
        events: [{ type: 'record' }],
        destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        connection: {},
        stage: { user_transform: false, dest_transform: true, send_to_destination: true },
        libraries: [],
      },
      'v0',
      'custom_audience',
    );

    expect(result).toEqual({
      dest_transform_output: [
        { dest_transformed_payload: { error: 'template evaluation failed' } },
      ],
    });
  });

  it('interleaves successes and errors when dest transform partially fails', async () => {
    const failedOutput = { error: 'invalid field mapping' };
    jest
      .spyOn(EventTesterService as unknown as DestTransformSpyService, 'runDestTransform')
      .mockResolvedValue([
        { payload: sampleOutput },
        { error: 'invalid field mapping' },
        { payload: { ...sampleOutput, endpoint: 'https://api.example.com/y' } },
      ]);

    jest
      .spyOn(
        EventTesterService as unknown as {
          sendPayloadsToDestination: (
            destination: string,
            transformedPayloads: unknown[],
          ) => Promise<{ responses: unknown[]; statuses: number[] }>;
        },
        'sendPayloadsToDestination',
      )
      .mockResolvedValue({ responses: ['ok-1', 'ok-2'], statuses: [200, 202] });

    const result = await EventTesterService.testEventV2(
      {
        events: [{ type: 'record' }, { type: 'record' }, { type: 'record' }],
        destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        connection: {},
        stage: { user_transform: false, dest_transform: true, send_to_destination: true },
        libraries: [],
      },
      'v0',
      'custom_audience',
    );

    // each entry groups its payload with its destination response; failed entries have no response
    expect(result.dest_transform_output).toEqual([
      {
        dest_transformed_payload: sampleOutput,
        destination_response: 'ok-1',
        destination_response_status: 200,
      },
      { dest_transformed_payload: failedOutput },
      {
        dest_transformed_payload: { ...sampleOutput, endpoint: 'https://api.example.com/y' },
        destination_response: 'ok-2',
        destination_response_status: 202,
      },
    ]);
  });
});

describe('EventTesterService.runUserTransform', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('reads camelCase versionId from transformed destination and calls userTransformHandler', async () => {
    // transformDestination capitalises top-level keys only:
    //   { transformations: [{ versionId: '...' }] }
    //   → { Transformations: [{ versionId: '...' }] }   (array contents untouched)
    //
    // runUserTransform must read Transformations[0]?.versionId (camelCase v)
    // to find the value and pass it to userTransformHandler.
    const innerHandler = jest
      .fn()
      .mockResolvedValue([{ transformedEvent: { type: 'record', transformed: true } }]);
    mockUserTransformHandler.mockReturnValue(innerHandler);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: true, dest_transform: false, send_to_destination: false },
          destination: {
            workspaceId: 'ws-1',
            destinationDefinition: {},
            transformations: [{ versionId: 'transform-v1' }],
          },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(innerHandler).toHaveBeenCalledWith(
      [expect.objectContaining({ metadata: { workspaceId: 'ws-1' } })],
      'transform-v1',
      [],
    );
    expect(result).toEqual([{ user_transformed_payload: { type: 'record', transformed: true } }]);
  });

  it('continues to dest_transform after successful user_transform', async () => {
    const innerHandler = jest
      .fn()
      .mockResolvedValue([{ transformedEvent: { type: 'record', transformed: true } }]);
    mockUserTransformHandler.mockReturnValue(innerHandler);

    jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          batchedRequest: sampleOutput,
          metadata: [{}] as any,
          destination: {} as any,
          batched: false,
          statusCode: 200,
        },
      ]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: true, dest_transform: true, send_to_destination: false },
          destination: {
            workspaceId: 'ws-1',
            destinationDefinition: {},
            transformations: [{ versionId: 'transform-v1' }],
          },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([
      {
        user_transformed_payload: { type: 'record', transformed: true },
        dest_transformed_payload: [sampleOutput],
      },
    ]);
  });

  it('runs full pipeline when user_transform succeeds', async () => {
    const innerHandler = jest
      .fn()
      .mockResolvedValue([{ transformedEvent: { type: 'record', transformed: true } }]);
    mockUserTransformHandler.mockReturnValue(innerHandler);

    jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          batchedRequest: sampleOutput,
          metadata: [{}] as any,
          destination: {} as any,
          batched: false,
          statusCode: 200,
        },
      ]);

    jest
      .spyOn(
        EventTesterService as unknown as {
          sendPayloadsToDestination: (
            destination: string,
            transformedPayloads: unknown[],
          ) => Promise<{ responses: unknown[]; statuses: number[] }>;
        },
        'sendPayloadsToDestination',
      )
      .mockResolvedValue({ responses: ['ok'], statuses: [200] });

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: true, dest_transform: true, send_to_destination: true },
          destination: {
            workspaceId: 'ws-1',
            destinationDefinition: {},
            transformations: [{ versionId: 'transform-v1' }],
          },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(result).toEqual([
      {
        user_transformed_payload: { type: 'record', transformed: true },
        dest_transformed_payload: [sampleOutput],
        destination_response: ['ok'],
        destination_response_status: [200],
      },
    ]);
  });
});

describe('EventTesterService.runDestTransform', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('selects and initializes the destination service by destination type and workspace', async () => {
    const init = jest.fn();
    const doRouterTransformation = jest.fn().mockResolvedValue([
      {
        batchedRequest: sampleOutput,
        metadata: [{}] as any,
        destination: {} as any,
        batched: false,
        statusCode: 200,
      },
    ]);
    const doProcessorTransformation = jest.fn();
    const service = {
      init,
      doRouterTransformation,
      doProcessorTransformation,
    } as unknown as DestinationService;
    const selectorSpy = jest
      .spyOn(ServiceSelector, 'getDestinationServiceByType')
      .mockReturnValue(service);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          message: { type: 'track', event: 'Webhook Triggered' },
          stage: { user_transform: false, dest_transform: true, send_to_destination: false },
          destination: { workspaceId: 'workspace-http', destinationDefinition: {} },
        }),
      ],
      'v0',
      'http',
    );

    expect(selectorSpy).toHaveBeenCalledWith('http', 'workspace-http', undefined);
    expect(init).toHaveBeenCalledTimes(1);
    expect(doRouterTransformation).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          metadata: { workspaceId: 'workspace-http', jobId: 1, isPreview: true },
        }),
      ],
      'http',
      'v0',
      {},
    );
    expect(doProcessorTransformation).not.toHaveBeenCalled();
    expect(result).toEqual([{ dest_transformed_payload: [sampleOutput] }]);
  });

  it('delegates to NativeIntegrationDestinationService.doRouterTransformation', async () => {
    const doRouterSpy = jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          batchedRequest: sampleOutput,
          metadata: [{}] as any,
          destination: {} as any,
          batched: false,
          statusCode: 200,
        },
      ]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: false, dest_transform: true, send_to_destination: false },
          destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        }),
      ],
      'v0',
      'custom_audience',
    );

    expect(doRouterSpy).toHaveBeenCalledTimes(1);
    expect(doRouterSpy).toHaveBeenCalledWith(
      [expect.objectContaining({ metadata: expect.objectContaining({ workspaceId: 'ws-1' }) })],
      'custom_audience',
      'v0',
      {},
    );
    expect(result).toEqual([{ dest_transformed_payload: [sampleOutput] }]);
  });

  it('falls back through processor transform for destinations without routerTransform capability', async () => {
    const process = jest.fn().mockResolvedValue(sampleOutput);
    jest.spyOn(FetchHandler, 'getDestHandler').mockReturnValue({ process });
    const doRouterSpy = jest.spyOn(
      NativeIntegrationDestinationService.prototype,
      'doRouterTransformation',
    );

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          message: { type: 'track', event: 'Product Viewed', userId: 'user-1' },
          stage: { user_transform: false, dest_transform: true, send_to_destination: false },
          destination: {
            id: 'dest-id',
            name: 'Test Destination',
            workspaceId: 'ws-1',
            destinationDefinition: {
              id: 'dest-def-id',
              name: '__event_tester_no_router__',
              displayName: 'Test Destination',
              config: {},
            },
            config: {},
            enabled: true,
            transformations: [],
            hasDynamicConfig: false,
          },
        }),
      ],
      'v0',
      '__event_tester_no_router__',
    );

    expect(doRouterSpy).not.toHaveBeenCalled();
    expect(process).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { type: 'track', event: 'Product Viewed', userId: 'user-1' },
        metadata: expect.objectContaining({ workspaceId: 'ws-1', jobId: 1 }),
        destination: expect.objectContaining({
          ID: 'dest-id',
          Name: 'Test Destination',
          WorkspaceID: 'ws-1',
        }),
      }),
      {},
    );
    expect(result).toEqual([{ dest_transformed_payload: [{ ...sampleOutput, userId: '' }] }]);
  });

  it('flattens array-valued batchedRequest entries to a uniform level', async () => {
    const output2 = { ...sampleOutput, endpoint: 'https://api.example.com/y' };
    jest
      .spyOn(NativeIntegrationDestinationService.prototype, 'doRouterTransformation')
      .mockResolvedValue([
        {
          batchedRequest: sampleOutput,
          metadata: [{}] as any,
          destination: {} as any,
          batched: false,
          statusCode: 200,
        },
        {
          batchedRequest: [sampleOutput, output2],
          metadata: [{}] as any,
          destination: {} as any,
          batched: true,
          statusCode: 200,
        },
      ]);

    const result = await EventTesterService.testEvent(
      [
        buildV1Event({
          stage: { user_transform: false, dest_transform: true, send_to_destination: false },
          destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        }),
      ],
      'v0',
      'custom_audience',
    );

    // flatMap normalizes: single object + array both become top-level entries
    expect(result).toEqual([{ dest_transformed_payload: [sampleOutput, sampleOutput, output2] }]);
  });
});
