const NodeCache = require('node-cache');
const { fetchWithProxy } = require('./fetch');
const logger = require('../logger');
const { responseStatusHandler, RespStatusError } = require('./utils');
const stats = require('./stats');
const { CONFIG_BACKEND_URL, configBackendRequestOptions } = require('./configBackend');

const tpCache = new NodeCache({ useClones: false });
// Versions that config backend reported as missing for a plan that exists, so a build that keeps
// sending one does not cost a failed lookup per event.
const missingVersionCache = new NodeCache({
  useClones: false,
  stdTTL: Number.parseInt(process.env.TP_MISSING_VERSION_CACHE_TTL_SECS, 10) || 300,
});
// Latest tracking plans are served for missing versions. A plan changes, so keep them short-lived.
const latestTpCache = new NodeCache({
  useClones: false,
  stdTTL: Number.parseInt(process.env.TP_LATEST_CACHE_TTL_SECS, 10) || 60,
});
const TRACKING_PLAN_URL = `${CONFIG_BACKEND_URL}/workspaces`;

async function fetchTrackingPlan(tpId, version, workspaceId) {
  const url =
    version === undefined
      ? `${TRACKING_PLAN_URL}/${workspaceId}/tracking-plans/${tpId}`
      : `${TRACKING_PLAN_URL}/${workspaceId}/tracking-plans/${tpId}?version=${version}`;
  const startTime = new Date();
  const response = await fetchWithProxy(url, configBackendRequestOptions());

  responseStatusHandler(response.status, 'Tracking plan', tpId, url);

  stats.timing('get_tracking_plan', startTime);
  return response.json();
}

async function getLatestTrackingPlan(tpId, workspaceId) {
  const key = `${workspaceId}::${tpId}::latest`;
  const cached = latestTpCache.get(key);
  if (cached) return cached;
  const latest = await fetchTrackingPlan(tpId, undefined, workspaceId);
  latestTpCache.set(key, latest);
  return latest;
}

/**
 * @param {*} tpId
 * @param {*} version
 * @param {*} workspaceId
 * @returns {Object}
 *
 * Gets the tracking plan from config backend.
 * Stores the tracking plan object in memory with time to live after which it expires.
 * tpId is updated any time user changes the code in transformation, so there wont be any stale code issues.
 *
 * When the plan exists but the version does not (config backend answers 404 for the version),
 * the latest version of the plan is returned instead of failing, so the event is validated
 * against the plan rather than dropped. A plan that does not exist still fails with 404.
 * The caller can read the version it got from the returned object's `version`.
 */
async function getTrackingPlan(tpId, version, workspaceId) {
  const trackingPlan = tpCache.get(`${tpId}::${version}`);
  if (trackingPlan) return trackingPlan;
  const missingKey = `${workspaceId}::${tpId}::${version}`;
  if (missingVersionCache.has(missingKey)) {
    return getLatestTrackingPlan(tpId, workspaceId).catch((error) => {
      logger.error(`Failed during latest trackingPlan fetch : ${error}`);
      stats.increment('get_tracking_plan_error');
      throw error;
    });
  }
  try {
    const myJson = await fetchTrackingPlan(tpId, version, workspaceId);
    tpCache.set(`${tpId}::${version}`, myJson);
    return myJson;
  } catch (error) {
    if (!(error instanceof RespStatusError && error.statusCode === 404)) {
      logger.error(`Failed during trackingPlan fetch : ${error}`);
      stats.increment('get_tracking_plan_error');
      throw error;
    }
    let latest;
    try {
      latest = await getLatestTrackingPlan(tpId, workspaceId);
    } catch (latestError) {
      // Throw the original 404 only when the plan itself is missing. A retryable or auth error
      // from the latest fetch keeps its own type, so the batch is retried and not dropped.
      logger.error(`Failed during latest trackingPlan fetch : ${latestError}`);
      stats.increment('get_tracking_plan_error');
      throw latestError instanceof RespStatusError && latestError.statusCode === 404
        ? error
        : latestError;
    }
    missingVersionCache.set(missingKey, true);
    logger.warn(
      `Tracking plan version ${version} not found for ${tpId} in workspace ${workspaceId}, validating against latest version ${latest.version}`,
    );
    stats.increment('get_tracking_plan_version_fallback');
    return latest;
  }
}

function findEventSchema(tp, eventType, eventName) {
  if (Object.hasOwn(tp, 'events')) {
    const ev = tp.events.find((e) => e.name === eventName && e.eventType === eventType);
    return ev?.rules;
  }

  let eventSchema;
  if (eventType !== 'track') {
    if (Object.prototype.hasOwnProperty.call(tp.rules, eventType)) {
      eventSchema = tp.rules[eventType];
    }
  } else if (Object.prototype.hasOwnProperty.call(tp.rules, 'events')) {
    const { events } = tp.rules;
    for (const event of events) {
      // eventName will be unique
      if (event.name === eventName) {
        eventSchema = event.rules;
        break;
      }
    }
  }
  return eventSchema;
}

/**
 * @param {*} tpId
 * @param {*} tpVersion
 * @param {*} eventType
 * @param {*} eventName
 * @param {*} workspaceId
 * @returns {{eventSchema: Object, version: *}}
 *
 * Gets the event schema together with the version of the plan it came from. The version differs
 * from tpVersion when the plan did not have that version and its latest version was served.
 */
async function getEventSchemaWithVersion(tpId, tpVersion, eventType, eventName, workspaceId) {
  try {
    const tp = await getTrackingPlan(tpId, tpVersion, workspaceId);
    return { eventSchema: findEventSchema(tp, eventType, eventName), version: tp.version };
  } catch (error) {
    logger.info(`Failed during eventSchema fetch : ${error.message}`);
    stats.increment('get_eventSchema_error');
    throw error;
  }
}

/**
 * @param {*} tpId
 * @param {*} tpVersion
 * @param {*} eventType
 * @param {*} eventName
 * @param {*} workspaceId
 * @returns {Object}
 *
 * Gets the event schema.
 */
async function getEventSchema(tpId, tpVersion, eventType, eventName, workspaceId) {
  const { eventSchema } = await getEventSchemaWithVersion(
    tpId,
    tpVersion,
    eventType,
    eventName,
    workspaceId,
  );
  return eventSchema;
}

module.exports = {
  getEventSchema,
  getEventSchemaWithVersion,
  getTrackingPlan,
};
