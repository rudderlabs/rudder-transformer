/* eslint-disable no-nested-ternary */
const Handlebars = require('handlebars');
const { getFieldValueFromMessage } = require('../../util');

// Objects are JSON-stringified because string coercion throws for objects without a usable
// toString/valueOf (e.g. a payload value like { "toString": "x" })
const isObject = (value) => value !== null && typeof value === 'object';

const formatValue = (value) => (isObject(value) ? JSON.stringify(value) : String(value));

/**
 * Escapes text the way Handlebars would, but leaves double quotes as they are: Slack and Discord
 * display &quot; literally. & < > stay escaped so values can't inject Slack mentions or links.
 * @param {string} text
 */
const toTemplateText = (text) =>
  new Handlebars.SafeString(Handlebars.escapeExpression(text).replace(/&quot;/g, '"'));

/**
 * Copy of json with object values JSON-stringified; other values are left for Handlebars to render.
 * Used as input to the default identify template, which renders each trait directly.
 * @param {*} json
 */
const stringifyObjectValues = (json) =>
  Object.fromEntries(
    Object.entries(json).map(([key, value]) => [
      key,
      isObject(value) ? toTemplateText(JSON.stringify(value)) : value,
    ]),
  );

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
 * Filters keys before serializing object values.
 * @param {*} json input json to be stringified
 * @param {string[]} [whiteListedTraits]
 * @returns Stringified Json
 */
const stringifyJSON = (json, whiteListedTraits) => {
  let output = '';
  Object.keys(json).forEach((key) => {
    if (whiteListedTraits?.length > 0 && !whiteListedTraits.includes(key)) {
      return;
    }
    output += `${key}: ${formatValue(json[key])} `;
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

module.exports = {
  stringifyJSON,
  stringifyObjectValues,
  toTemplateText,
  getName,
  getWhiteListedTraits,
  buildDefaultTraitTemplate,
};
