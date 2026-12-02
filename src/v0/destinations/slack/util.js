/* eslint-disable no-nested-ternary */
const Handlebars = require('handlebars');
const { isNil, mapValues } = require('lodash');
const { getFieldValueFromMessage } = require('../../util');

/**
 * Converts a value to a string, or to its JSON when that conversion throws (an object without a
 * usable toString/valueOf, e.g. a payload value like { "toString": "x" }).
 * @param {*} value
 * @returns {string}
 */
const toText = (value) => {
  try {
    return `${value}`;
  } catch {
    return JSON.stringify(value);
  }
};

/**
 * get the name value from following heirarchy
 * traits.name
 * traits.firstName+traits.lastName (or either)
 * traits.username
 * traits.email
 * properties.email
 * userId
 * anonymousId
 * @param {*} message
 * @returns uname
 */
const getName = (message) => {
  const traits = getFieldValueFromMessage(message, 'traits');
  const uName =
    traits?.name ||
    (traits?.firstName
      ? traits?.lastName
        ? `${traits?.firstName}${traits?.lastName}`
        : traits?.firstName
      : undefined) ||
    traits?.username ||
    (message?.properties ? message?.properties.email : undefined) ||
    traits?.email ||
    (message.userId ? `User ${message.userId}` : undefined) ||
    `Anonymous user ${message.anonymousId}`;

  return uName;
};

/**
 * To get whitelisted traits from config
 * @param {*} destination
 * @param {*} traitsList map the whitelisted traits to this list
 */
const getWhiteListedTraits = (destination) => {
  const traitsList = [];
  if (destination?.Config?.whitelistedTraitsSettings) {
    destination.Config.whitelistedTraitsSettings.forEach((whiteListTrait) => {
      if (whiteListTrait.trait) {
        const tmpWhitelistTrait = whiteListTrait.trait.trim();
        if (tmpWhitelistTrait.trim().length > 0) {
          traitsList.push(tmpWhitelistTrait);
        }
      }
    });
  }
  return traitsList;
};

/**
 * Formats selected traits and properties as key/value text.
 * @param {*} json input json to be stringified
 * @param {string[]} [whiteListedTraits]
 * @returns {string} key/value text
 */
const stringifyJSON = (json, whiteListedTraits) => {
  let output = '';
  Object.keys(json).forEach((key) => {
    if (whiteListedTraits?.length > 0 && !whiteListedTraits.includes(key)) {
      return;
    }
    output += `${key}: ${toText(json[key])} `;
  });
  return output;
};

/* build default identify template
 * if whitelisted traits are present build on it
 * else build the entire traits object
 */
const buildDefaultTraitTemplate = (traitsList, traits, template) => {
  let generatedStringFromTemplate = template;
  // build template with whitelisted traits
  traitsList.forEach((trait) => {
    generatedStringFromTemplate += `${trait}: {{"${trait}"}} `;
  });
  // else with all traits
  if (traitsList.length === 0) {
    Object.keys(traits).forEach((traitKey) => {
      generatedStringFromTemplate += `${traitKey}: {{"${traitKey}"}} `;
    });
  }
  return generatedStringFromTemplate;
};

/**
 * Renders the default identify text. If rendering throws because a value can't be converted to a
 * string, renders again with values converted by toText (null/undefined stay empty).
 * @param {string} prefix
 * @param {string[]} traitsList
 * @param {*} traits
 * @param {*} templateInput
 */
const renderDefaultIdentify = (prefix, traitsList, traits, templateInput) => {
  const template = Handlebars.compile(buildDefaultTraitTemplate(traitsList, traits, prefix));
  try {
    return template(templateInput);
  } catch {
    return template(mapValues(templateInput, (value) => (isNil(value) ? value : toText(value))));
  }
};

module.exports = {
  stringifyJSON,
  renderDefaultIdentify,
  getName,
  getWhiteListedTraits,
};
