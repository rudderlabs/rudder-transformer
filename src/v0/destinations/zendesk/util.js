const { ConfigurationError, NetworkError } = require('@rudderstack/integrations-lib');
const { handleHttpRequest: networkRequest } = require('../../../adapters/network');
const { REFRESH_TOKEN } = require('../../../adapters/networkhandler/authConstants');
const { isHttpStatusSuccess, getEventType } = require('../../util');
const tags = require('../../util/tags');
const { getDynamicErrorType } = require('../../../adapters/utils/networkUtils');
const { HTTP_STATUS_CODES } = require('../../util/constant');
const { EventType } = require('../../../constants');

// A v2 401 must interrupt even best-effort intermediate calls so router can refresh the token.
const handleHttpRequest = async (method, endpoint, ...args) => {
  const result = await networkRequest(method, endpoint, ...args);
  const headers = args.find((arg) => arg?.headers)?.headers;
  if (result.processedResponse?.status === 401 && headers?.Authorization?.startsWith('Bearer ')) {
    throw new NetworkError(
      '[Zendesk]: OAuth access token was rejected',
      401,
      { [tags.TAG_NAMES.ERROR_TYPE]: getDynamicErrorType(401) },
      result.processedResponse.response,
      REFRESH_TOKEN,
    );
  }
  return result;
};

/**
 * Get source name from config or return 'Rudder' as default source name
 * @param {*} config
 * @returns
 */
const getSourceName = (config) => {
  const { sourceName } = config;
  if (sourceName?.trim()?.toLowerCase() === 'zendesk') {
    throw new ConfigurationError('Invalid source name. The source name `zendesk` is not allowed.');
  }
  return sourceName || 'Rudder';
};

const getStatusCode = ({ message }) =>
  getEventType(message) === EventType.IDENTIFY
    ? HTTP_STATUS_CODES.SUPPRESS_EVENTS
    : HTTP_STATUS_CODES.OK;

const getUserIdentities = async (endpoint, headers, metadata) => {
  const statTags = {
    metadata,
    destType: 'zendesk',
    endpointPath: 'users/userId/identities',
    feature: 'transformation',
    requestMethod: 'GET',
    module: 'router',
  };

  const { processedResponse: response } = await handleHttpRequest(
    'GET',
    endpoint,
    {
      headers,
    },
    statTags,
  );

  if (isHttpStatusSuccess(response.status)) {
    const { identities } = response?.response || {};
    return identities;
  }

  throw new NetworkError(
    '[Zendesk]: unable to get user identities',
    response.status,
    {
      [tags]: getDynamicErrorType(response.status),
    },
    response.response,
  );
};

const deleteEmailFromUser = async (endpoint, headers, metadata) => {
  const statTags = {
    metadata,
    destType: 'zendesk',
    endpointPath: '/users',
    feature: 'transformation',
    requestMethod: 'DELETE',
    module: 'router',
  };

  const { processedResponse: response } = await handleHttpRequest(
    'DELETE',
    endpoint,
    {
      headers,
    },
    statTags,
  );

  if (!isHttpStatusSuccess(response.status)) {
    throw new NetworkError(
      '[Zendesk]: unable to remove email from user',
      response.status,
      {
        [tags]: getDynamicErrorType(response.status),
      },
      response.response,
    );
  }
};

const updatePrimaryEmailOfUser = async (endpoint, payload, headers, metadata) => {
  const statTags = {
    metadata,
    destType: 'zendesk',
    endpointPath: '/users',
    feature: 'transformation',
    requestMethod: 'PUT',
    module: 'router',
  };

  const { processedResponse: response } = await handleHttpRequest(
    'PUT',
    endpoint,
    payload,
    {
      headers,
    },
    statTags,
  );

  if (!isHttpStatusSuccess(response.status)) {
    throw new NetworkError(
      '[Zendesk]: unable to update primary email of the user',
      response.status,
      {
        [tags]: getDynamicErrorType(response.status),
      },
      response.response,
    );
  }
};

const createOrUpdateUser = async (payload, endpoint, headers, metadata) => {
  const statTags = {
    metadata,
    destType: 'zendesk',
    endpointPath: '/create_or_update.json',
    feature: 'transformation',
    requestMethod: 'POST',
    module: 'router',
  };

  const { processedResponse: response } = await handleHttpRequest(
    'POST',
    endpoint,
    payload,
    {
      headers,
    },
    statTags,
  );

  if (isHttpStatusSuccess(response.status)) {
    return response.response?.user?.id;
  }

  throw new NetworkError(
    '[Zendesk]: unable to create or update user',
    response.status,
    {
      [tags]: getDynamicErrorType(response.status),
    },
    response.response,
  );
};

const removeUserFromOrganizationMembership = async (endpoint, headers, metadata) => {
  const statTags = {
    metadata,
    destType: 'zendesk',
    endpointPath: '/membershipId.json',
    feature: 'transformation',
    requestMethod: 'DELETE',
    module: 'router',
  };

  const { processedResponse: response } = await handleHttpRequest(
    'DELETE',
    endpoint,
    {
      headers,
    },
    statTags,
  );

  if (!isHttpStatusSuccess(response.status)) {
    throw new NetworkError(
      '[Zendesk]: unable to remove user from organization',
      response.status,
      {
        [tags]: getDynamicErrorType(response.status),
      },
      response.response,
    );
  }
};

module.exports = {
  getSourceName,
  getStatusCode,
  handleHttpRequest,
  getUserIdentities,
  deleteEmailFromUser,
  updatePrimaryEmailOfUser,
  createOrUpdateUser,
  removeUserFromOrganizationMembership,
};
