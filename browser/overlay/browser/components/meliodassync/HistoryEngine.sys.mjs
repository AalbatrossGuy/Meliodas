import {
  HistoryReset,
  RESET_RECORD_ID,
} from "moz-src:///browser/components/meliodassync/HistoryReset.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesSyncUtils: "resource://gre/modules/PlacesSyncUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const COLLECTION = "history";
const FIRST_SYNC_DAYS = 30;
const URL_SCAN_LIMIT = 5000;
const COMPARED_VISITS = 20;
const LAST_UPLOAD_SETTING = "historyLastUploadAt";
const OBSERVED_EVENTS = ["page-visited", "page-removed"];
const SYNCABLE_URL = /^https?:/i;

const changedGuids = new Set();
const removedGuids = new Set();
const incomingGuids = new Set();
let sessionScanDone = false;

function isExpiry(event) {
  return (
    event.type === "page-removed" &&
    event.reason === PlacesVisitRemoved.REASON_EXPIRED
  );
}

function noteChange(event) {
  const isWholePageRemoved =
    event.type === "page-removed" && event.isRemovedFromStore;
  const [noted, cleared] = isWholePageRemoved
    ? [removedGuids, changedGuids]
    : [changedGuids, removedGuids];
  noted.add(event.pageGuid);
  cleared.delete(event.pageGuid);
}

function onPlacesEvents(events) {
  if (HistoryReset.isRemovingVisits) {
    return;
  }
  for (const event of events) {
    const ignored =
      !event.pageGuid ||
      event.hidden ||
      incomingGuids.has(event.pageGuid) ||
      isExpiry(event) ||
      !SYNCABLE_URL.test(event.url);
    if (!ignored) {
      noteChange(event);
    }
  }
}

async function scanVisitsSince(since) {
  const urls = await lazy.PlacesSyncUtils.history.getAllURLs({
    since,
    limit: URL_SCAN_LIMIT,
  });
  for (const url of urls.filter(candidate => SYNCABLE_URL.test(candidate))) {
    const guid = await lazy.PlacesSyncUtils.history.fetchGuidForURL(url);
    if (guid) {
      changedGuids.add(guid);
    }
  }
}

function scanStartDate() {
  const lastUpload = SyncSettings.storedJson(LAST_UPLOAD_SETTING, 0);
  const firstSyncStart = Date.now() - FIRST_SYNC_DAYS * 24 * 60 * 60 * 1000;
  return new Date(Math.max(lastUpload, firstSyncStart));
}

function visitDate(visit) {
  return lazy.PlacesSyncUtils.history.clampVisitDate(
    lazy.PlacesUtils.toDate(Math.round(visit.date))
  );
}

function visitKey(visit, date = visitDate(visit)) {
  return `${date.getTime()}:${visit.type}`;
}

function unseenVisits(incoming, local, knownTransitions) {
  const seen = new Set(local.map(visit => visitKey(visit)));
  const oldestCompared = Math.max(
    HistoryReset.clearedAt + 1,
    local.length >= COMPARED_VISITS ? visitDate(local.at(-1)).getTime() : 0
  );
  const unseen = [];
  for (const visit of incoming) {
    const isUsable =
      Number.isFinite(visit?.date) && knownTransitions.has(visit.type);
    const date = isUsable ? visitDate(visit) : null;
    const key = date && visitKey(visit, date);
    if (date && date.getTime() >= oldestCompared && !seen.has(key)) {
      seen.add(key);
      unseen.push({ date, transition: visit.type });
    }
  }
  return unseen;
}

async function toPageInfo(fields) {
  const knownTransitions = new Set(
    Object.values(lazy.PlacesUtils.history.TRANSITIONS)
  );
  const local = await lazy.PlacesSyncUtils.history.fetchVisitsForURL(
    fields.histUri
  );
  const visits = unseenVisits(fields.visits, local, knownTransitions);
  if (!visits.length) {
    return null;
  }
  return { guid: fields.id, url: fields.histUri, title: fields.title, visits };
}

async function followRename(id, url) {
  const localGuid = await lazy.PlacesSyncUtils.history.fetchGuidForURL(url);
  if (localGuid && localGuid !== id && changedGuids.delete(localGuid)) {
    changedGuids.add(id);
  }
}

async function hasVisits(guid) {
  const info = await lazy.PlacesSyncUtils.history.fetchURLInfoForGuid(guid);
  const visits =
    info && (await lazy.PlacesSyncUtils.history.fetchVisitsForURL(info.url));
  return Boolean(visits?.length);
}

async function applyRecord({ id, fields, isContested }) {
  if (fields.clearedAt && (await hasVisits(id))) {
    changedGuids.add(id);
    return;
  }
  incomingGuids.add(id);
  if (fields.deleted) {
    await lazy.PlacesUtils.history.remove(id);
    return;
  }
  if (!SYNCABLE_URL.test(fields.histUri ?? "")) {
    return;
  }
  const pageInfo = await toPageInfo(fields);
  if (pageInfo) {
    await followRename(id, fields.histUri);
    await lazy.PlacesUtils.history.insertMany([pageInfo]);
  }
  if (isContested) {
    const { histUri } = fields;
    const guid = await lazy.PlacesSyncUtils.history.fetchGuidForURL(histUri);
    changedGuids.add(guid ?? id);
  }
}

async function applyIncoming(records) {
  for (const record of records) {
    try {
      await applyRecord(record);
    } catch (error) {
      console.warn("Meliodas sync: skipped a history record", error);
    }
  }
}

async function visitedEntry(guid) {
  const info = await lazy.PlacesSyncUtils.history.fetchURLInfoForGuid(guid);
  if (!info) {
    return null;
  }
  const allVisits = await lazy.PlacesSyncUtils.history.fetchVisitsForURL(
    info.url
  );
  const visits = allVisits.filter(
    visit => visitDate(visit).getTime() > HistoryReset.clearedAt
  );
  if (allVisits.length && !visits.length) {
    return null;
  }
  return {
    id: guid,
    fields: { id: guid, histUri: info.url, title: info.title || "", visits },
  };
}

async function outgoingEntries(visitedGuids, deletedGuids) {
  const entries = new Map();
  for (const guid of visitedGuids) {
    const entry = await visitedEntry(guid);
    if (entry) {
      entries.set(guid, entry);
    }
  }
  for (const guid of deletedGuids) {
    if (!entries.has(guid)) {
      entries.set(guid, { id: guid, fields: { id: guid, deleted: true } });
    }
  }
  return [...entries.values()];
}

async function resetEntries(collection, clearedAt) {
  const removals = [];
  for (const id of await collection.liveIds()) {
    if (id === RESET_RECORD_ID) {
      continue;
    }
    if (await hasVisits(id)) {
      changedGuids.add(id);
    } else {
      removals.push({ id, fields: { id, deleted: true, clearedAt } });
    }
  }
  return [{ id: RESET_RECORD_ID, fields: { clearedAt } }, ...removals];
}

async function receiveAll(records, isFirstPull) {
  const reset = records.find(({ id }) => id === RESET_RECORD_ID);
  if (reset) {
    await HistoryReset.receive(reset, { keepsLocalVisits: isFirstPull });
  }
  await applyIncoming(records.filter(record => record !== reset));
}

function takeAll(guids) {
  const taken = [...guids];
  guids.clear();
  return taken;
}

function putBack(guids, taken) {
  taken.forEach(guid => guids.add(guid));
}

export const HistoryEngine = {
  name: COLLECTION,
  collections: [COLLECTION],

  startTracking() {
    PlacesObservers.addListener(OBSERVED_EVENTS, onPlacesEvents);
  },

  stopTracking() {
    PlacesObservers.removeListener(OBSERVED_EVENTS, onPlacesEvents);
  },

  hasPending() {
    return (
      !sessionScanDone ||
      changedGuids.size > 0 ||
      removedGuids.size > 0 ||
      HistoryReset.requestedAt > 0
    );
  },

  forget() {
    sessionScanDone = false;
    changedGuids.clear();
    removedGuids.clear();
  },

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    if (!sessionScanDone) {
      await scanVisitsSince(scanStartDate());
      sessionScanDone = true;
    }
    const { records } = await collection.pull(SyncSettings.cursor(COLLECTION), {
      excludeOwn: SyncSettings.hasSynced(COLLECTION),
    });
    const requestedAt = HistoryReset.requestedAt;
    if (requestedAt) {
      await HistoryReset.receive(
        { fields: { clearedAt: requestedAt } },
        { keepsLocalVisits: false }
      );
    }
    await receiveAll(records, !SyncSettings.hasSynced(COLLECTION));
    const resetting = requestedAt
      ? await resetEntries(collection, requestedAt)
      : [];
    const visitedGuids = takeAll(changedGuids);
    const deletedGuids = takeAll(removedGuids);
    const uploadStartedAt = Date.now();
    try {
      const outgoing = await outgoingEntries(visitedGuids, deletedGuids);
      const resetIds = new Set(resetting.map(({ id }) => id));
      await collection.push([
        ...resetting,
        ...outgoing.filter(({ id }) => !resetIds.has(id)),
      ]);
    } catch (error) {
      putBack(changedGuids, visitedGuids);
      putBack(removedGuids, deletedGuids);
      throw error;
    }
    SyncSettings.storeJson(LAST_UPLOAD_SETTING, uploadStartedAt);
    HistoryReset.finishRequest(requestedAt);
    await collection.keepCursor(COLLECTION);
    incomingGuids.clear();
  },
};
