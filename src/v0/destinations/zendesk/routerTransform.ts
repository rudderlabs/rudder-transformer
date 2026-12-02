import { InstrumentationError } from '@rudderstack/integrations-lib';
import {
  DestinationIntegration,
  ChunkBatchStrategy,
  type AlreadyDelivered,
  type TransformedEvent,
  type BatchStrategy,
} from '../../../services/destination/destinationIntegration/destinationIntegration';
import { zendeskInputSchema, type ZendeskInput } from './types';
import { createClient } from './utils';
import { identify } from './identify';
import { group } from './group';
import { track } from './track';
import { zendeskDelivery } from './delivery';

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
    const handlers: Record<string, typeof identify | typeof group | typeof track> = {
      identify,
      group,
      track,
    };
    const handler = handlers[message.type];
    if (!handler) throw new InstrumentationError(`Event type ${message.type} is not supported`);
    return handler(client, message, Config);
  }

  getBatchStrategy(): BatchStrategy<Record<string, unknown>> {
    return new ChunkBatchStrategy({ maxItems: 1, wrapBody: ([body]) => body });
  }

  getInputSchema(): typeof zendeskInputSchema {
    return zendeskInputSchema;
  }
}

export const Integration = ZendeskIntegration;
