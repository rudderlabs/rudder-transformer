import {
  createUser,
  findUser,
  getSourceName,
  getTrackUser,
  makeDeliveryRequest,
  type ZendeskClient,
} from './utils';
import type { ZendeskInput, ZendeskMessage } from './types';

export const track = async (
  client: ZendeskClient,
  message: ZendeskMessage,
  config: ZendeskInput['destination']['Config'],
) => {
  const { email, traits } = getTrackUser(message);
  const user =
    (await findUser(client, email)) ?? (await createUser(client, message, config, traits));
  const source = getSourceName(config);
  return makeDeliveryRequest(client, `users/${user.id}/events`, {
    event: {
      description: message.event,
      type: message.event,
      source,
      properties: message.properties,
    },
    profile: {
      type: message.event,
      source,
      identifiers: [{ type: 'email', value: user.email ?? email }],
    },
  });
};
