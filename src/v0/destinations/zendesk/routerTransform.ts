import { InstrumentationError } from '@rudderstack/integrations-lib';
import {
  DestinationIntegration,
  ChunkBatchStrategy,
  type AlreadyDelivered,
  type TransformedEvent,
  type BatchStrategy,
} from '../../../services/destination/destinationIntegration/destinationIntegration';
import { zendeskInputSchema, type ZendeskInput } from './types';
import { createClient, requireUserId } from './utils';
import { identify } from './identify';
import { group } from './group';
import { track } from './track';
import { zendeskDelivery } from './delivery';

const handlers = new Map<string, typeof identify | typeof group | typeof track>([
  ['identify', identify],
  ['group', group],
  ['track', track],
]);

class ZendeskIntegration extends DestinationIntegration<
  Record<string, unknown>,
  typeof zendeskInputSchema
> {
  static readonly delivery = zendeskDelivery;

  async transformEvent(input: ZendeskInput): Promise<TransformedEvent | AlreadyDelivered> {
    const client = createClient(input);
    const {
      message,
      destination: { Config },
    } = input;
    const type = message.type?.toLowerCase();
    const handler = handlers.get(type || '');
    if (!handler) throw new InstrumentationError(`Event type ${type} is not supported`);
    if (type !== 'group' || !Config.sendGroupCallsWithoutUserId) requireUserId(message);
    return handler(client, { ...message, type }, Config);
  }

  getBatchStrategy(): BatchStrategy<Record<string, unknown>> {
    return new ChunkBatchStrategy({ maxItems: 1, wrapBody: ([body]) => body });
  }

  getInputSchema(): typeof zendeskInputSchema {
    return zendeskInputSchema;
  }
}

export const Integration = ZendeskIntegration;
