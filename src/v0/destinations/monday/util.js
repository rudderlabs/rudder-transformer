const { isNumber } = require('lodash');
const {
  NetworkError,
  ConfigurationError,
  InstrumentationError,
} = require('@rudderstack/integrations-lib');
const { httpPOST } = require('../../../adapters/network');
const { processAxiosResponse } = require('../../../adapters/utils/networkUtils');
const { getDestinationExternalID, isDefinedAndNotNull } = require('../../util');
const { getDynamicErrorType } = require('../../../adapters/utils/networkUtils');
const tags = require('../../util/tags');
const { JSON_MIME_TYPE } = require('../../util/constant');

// The board id is interpolated unquoted into GraphQL and can come from the event,
// so anything but digits could change the query.
const BOARD_ID_REGEX = /^\d+$/;

/**
 * Returns the board id from the event's externalId, else from the destination config.
 * Throws unless the id is digits only.
 * @param {*} message
 * @param {*} Config
 * @returns {string}
 */
const getBoardId = (message, Config) => {
  const externalBoardId = getDestinationExternalID(message, 'boardId');
  const boardId = externalBoardId || Config.boardId;
  if (!boardId) {
    throw new ConfigurationError('boardId is a required field');
  }
  const normalizedBoardId = ['string', 'number'].includes(typeof boardId)
    ? String(boardId).trim()
    : '';
  if (!BOARD_ID_REGEX.test(normalizedBoardId)) {
    if (externalBoardId) {
      throw new InstrumentationError('boardId in externalId must contain only digits');
    }
    throw new ConfigurationError('boardId must contain only digits');
  }
  return normalizedBoardId;
};

/**
 * This function is taking the board(received from the lookup call) and groupTitle as parameter
 * and returning the groupId.
 * @param {*} groupTitle
 * @param {*} board
 * @returns
 */
const getGroupId = (groupTitle, board) => {
  const { groups } = board.boards[0];

  if (!groups || !Array.isArray(groups)) {
    throw new ConfigurationError(`No groups found in the board`);
  }

  let groupId;
  groups.forEach((group) => {
    if (group.title === groupTitle) {
      groupId = group.id;
    }
  });
  if (groupId) {
    return JSON.stringify(groupId);
  }
  throw new ConfigurationError(`Group ${groupTitle} doesn't exist in the board`);
};

/**
 * This function is taking the board(received from the lookup call) and columnTitle as parameter
 * and returning the columnId.
 * @param {*} columnTitle
 * @param {*} board
 * @returns
 */
const getColumnId = (columnTitle, board) => {
  const { columns } = board.boards[0];

  if (!columns || !Array.isArray(columns)) {
    throw new ConfigurationError(`No columns found in the board`);
  }

  let columnId;
  columns.forEach((column) => {
    if (column.title === columnTitle) {
      columnId = column.id;
    }
  });
  if (columnId) {
    return columnId;
  }
  throw new ConfigurationError(`Column ${columnTitle} doesn't exist in the board`);
};

/**
 * This function is used to get the ColumnValue for a particular columnId
 * @param {*} properties - this is {message.properties} of the input payload
 * @param {*} columnName - The columnName from the web-app mapping that needs to be updated
 * @param {*} key - key from the web-app the user has mapped the columnName to.
 * @param {*} board - boardData from the lookup call
 * @returns
 */
const getColumnValue = (properties, columnName, key, board) => {
  const { columns } = board.boards[0];

  if (!columns || !Array.isArray(columns)) {
    throw new ConfigurationError(`No columns found in the board`);
  }

  let columnValue;
  columns.forEach((column) => {
    if (column.title === columnName && properties[key]) {
      switch (column.type) {
        case 'color':
          columnValue = { label: properties[key] };
          break;
        case 'boolean':
          columnValue = { checked: true };
          break;
        case 'numeric':
          if (isNumber(parseInt(properties[key], 10))) {
            columnValue = properties[key];
          }
          break;
        case 'text':
          columnValue = properties[key];

          break;
        case 'country':
          if (properties.countryCode) {
            columnValue = {
              countryName: properties[key],
              countryCode: properties.countryCode,
            };
          }
          break;
        case 'email':
          columnValue = {
            email: properties[key],
            text: properties.emailText,
          };
          if (!columnValue.text) {
            columnValue.text = columnValue.email;
          }
          break;
        case 'location':
          if (
            properties.latitude &&
            properties.longitude &&
            parseFloat(properties.latitude) < 90.0 &&
            parseFloat(properties.latitude) >= -90.0 &&
            parseFloat(properties.longitude) < 180.0 &&
            parseFloat(properties.longitude) >= -180.0
          )
            columnValue = {
              address: properties[key],
              lat: properties.latitude,
              lng: properties.longitude,
            };
          break;
        case 'phone':
          if (properties[key] && properties?.countryShortName) {
            columnValue = {
              phone: properties[key],
              countryShortName: properties.countryShortName,
            };
          }
          break;
        case 'rating':
          if (isNumber(parseInt(properties[key], 10))) {
            columnValue = parseInt(properties[key], 10);
          }
          break;
        case 'link':
          columnValue = { url: properties[key], text: properties.linkText };
          if (!columnValue.text) {
            columnValue.text = columnValue.url;
          }
          break;
        case 'long-text':
          columnValue = { text: properties[key] };
          break;
        case 'timezone':
          columnValue = { timezone: properties[key] };
          break;
        default:
      }
    }
  });
  return columnValue;
};

/**
 * This function is used to map all the columnValues that in the item to be created.
 * eg. output - columnValues = {
 *   status: { label: Done },
 *   checkbox: { checked: "true" }
 * }
 * @param {*} properties
 * @param {*} columnToPropertyMapping
 * @param {*} board
 * @returns
 */
const mapColumnValues = (properties, columnToPropertyMapping, board) => {
  const columnValues = {};
  if (isDefinedAndNotNull(columnToPropertyMapping) && Array.isArray(columnToPropertyMapping)) {
    columnToPropertyMapping.forEach((mapping) => {
      columnValues[getColumnId(mapping.from, board)] = getColumnValue(
        properties,
        mapping.from,
        mapping.to,
        board,
      );
    });
  }
  return JSON.stringify(columnValues);
};

/**
 * This function is used to do the lookup call to get the board Details using the board Id.
 * @param {*} url
 * @param {*} boardID
 * @param {*} apiToken
 * @returns
 */
const getBoardDetails = async (url, boardID, apiToken, metadata) => {
  const clientResponse = await httpPOST(
    url,
    {
      query: `query { boards (ids: ${boardID}) { name, columns {id title type settings_str}, groups {id title} }}`,
    },
    {
      headers: {
        'Content-Type': JSON_MIME_TYPE,
        Authorization: `${apiToken}`,
      },
    },
    {
      destType: 'monday',
      feature: 'transformation',
      endpointPath: '/v2',
      requestMethod: 'POST',
      module: 'router',
      metadata,
    },
  );
  const boardDetailsResponse = processAxiosResponse(clientResponse);
  if (boardDetailsResponse.status !== 200) {
    throw new NetworkError(
      `The lookup call could not be completed with the error:
      ${JSON.stringify(boardDetailsResponse.response)}`,
      boardDetailsResponse.status,
      {
        [tags.TAG_NAMES.ERROR_TYPE]: getDynamicErrorType(boardDetailsResponse.status),
      },
      boardDetailsResponse.response,
    );
  }

  if (!boardDetailsResponse.response?.data?.boards?.length) {
    throw new ConfigurationError(`The board with boardId ${boardID} does not exist`);
  }

  return boardDetailsResponse;
};

/**
 * This function is used to populate the final payload to be sent to the destination.
 * @param {*} message
 * @param {*} Config
 * @param {*} boardDeatailsResponse
 * @returns
 */
const populatePayload = (message, Config, boardDeatailsResponse) => {
  const { groupTitle, columnToPropertyMapping } = Config;
  const payload = {};
  const boardId = getBoardId(message, Config);

  const columnValues = mapColumnValues(
    message.properties,
    columnToPropertyMapping,
    boardDeatailsResponse.response?.data,
  );
  const items = [
    `board_id: ${boardId}`,
    `item_name: ${JSON.stringify(message.properties?.name)}`,
    `column_values: ${JSON.stringify(columnValues)}`,
  ];
  if (groupTitle) {
    if (!message.properties?.name) {
      throw new InstrumentationError('Item name is required to create an item');
    }
    const groupId = getGroupId(groupTitle, boardDeatailsResponse.response?.data);
    items.push(`group_id: ${groupId}`);
  }
  const itemsQuery = items.join(', ');
  payload.query = `mutation { create_item (${itemsQuery}) {id}}`;
  return payload;
};

const checkAllowedEventNameFromUI = (event, Config) => {
  const { whitelistedEvents } = Config;
  let allowEvent;
  if (whitelistedEvents && whitelistedEvents.length > 0) {
    allowEvent = whitelistedEvents.some(
      (whiteListedEvent) => whiteListedEvent?.eventName?.toLowerCase() === event.toLowerCase(),
    );
  }
  return !!allowEvent;
};

module.exports = {
  getBoardId,
  getBoardDetails,
  populatePayload,
  checkAllowedEventNameFromUI,
};
