import { getDestinationVersion } from '../../../util/utils';
import {
  authExpired,
  type DeliverySpec,
} from '../../../services/destination/destinationIntegration/destinationIntegration';
import { isInvalidOAuthToken } from './utils';

export const zendeskDelivery: DeliverySpec = {
  statusOverrides: {
    401: (ctx, fallback) => {
      if (
        getDestinationVersion(ctx.request.destinationVersion) >= 2 &&
        isInvalidOAuthToken(ctx.response)
      ) {
        return authExpired('Zendesk OAuth access token expired');
      }
      return fallback();
    },
  },
};
