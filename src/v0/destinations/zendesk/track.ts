import { NetworkError } from '@rudderstack/integrations-lib';
import {
  createUser,
  findUser,
  getSourceName,
  getTrackUser,
  isPermanentZendeskError,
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
  let foundUser;
  try {
    foundUser = await findUser(client, email);
  } catch (error) {
    if (!isPermanentZendeskError(error)) throw error;
    const response = error.destinationResponse as unknown as { error?: string } | undefined;
    throw new NetworkError(
      `Failed to fetch user with email: ${email} due to ${response?.error}`,
      error.status,
    );
  }
  const created = !foundUser?.id;
  const user = created ? await createUser(client, message, config, traits) : foundUser;
  if (created && !user.email) {
    throw new NetworkError(
      `Failed to fetch user with email: ${email} due to User email not found`,
      400,
    );
  }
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
      identifiers: [{ type: 'email', value: created ? user.email : email }],
    },
  });
};
