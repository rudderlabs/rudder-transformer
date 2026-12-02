/* eslint-disable no-nested-ternary */
const Handlebars = require('handlebars');
const { isObjectLike, mapValues } = require('lodash');
const { getFieldValueFromMessage } = require('../../util');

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
 * Objects are JSON-stringified: string coercion throws for objects without a usable
 * toString/valueOf (e.g. a payload value like { "toString": "x" }).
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
    const value = json[key];
    output += `${key}: ${isObjectLike(value) ? JSON.stringify(value) : String(value)} `;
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
  if (traitsList.length === 0 && !!traits) {
    Object.keys(traits).forEach((traitKey) => {
      generatedStringFromTemplate += `${traitKey}: {{"${traitKey}"}} `;
    });
  }
  return generatedStringFromTemplate;
};

/**
 * Renders the default identify text. The template renders each trait directly, so object values
 * are JSON-stringified first (Handlebars' own coercion throws on some objects).
 * @param {string} prefix
 * @param {string[]} traitsList
 * @param {*} traits
 * @param {*} templateInput
 */
const renderDefaultIdentify = (prefix, traitsList, traits, templateInput) =>
  Handlebars.compile(buildDefaultTraitTemplate(traitsList, traits, prefix))(
    mapValues(templateInput, (value) => (isObjectLike(value) ? JSON.stringify(value) : value)),
  );

module.exports = {
  stringifyJSON,
  renderDefaultIdentify,
  getName,
  getWhiteListedTraits,
};
