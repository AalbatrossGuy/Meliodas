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
const LAST_UPLOAD_SETTING = "historyLastUploadAt";
const OBSERVED_EVENTS = ["page-visited", "page-removed"];
const SYNCABLE_URL = /^https?:/i;

const changedGuids = new Set();
const incomingGuids = new Set();
let sessionScanDone = false;

function isExpiry(event) {
  return (
    event.type === "page-removed" &&
    event.reason === PlacesVisitRemoved.REASON_EXPIRED
  );
}

function onPlacesEvents(events) {
  for (const event of events) {
    const ignored =
      !event.pageGuid ||
      event.hidden ||
      incomingGuids.has(event.pageGuid) ||
      isExpiry(event) ||
      !SYNCABLE_URL.test(event.url);
    if (!ignored) {
      changedGuids.add(event.pageGuid);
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

function visitKey(visit) {
  return `${visit.date}:${visit.type}`;
}

async function toPageInfo(fields) {
  const knownTransitions = new Set(
    Object.values(lazy.PlacesUtils.history.TRANSITIONS)
  );
  const existing = new Set(
    (await lazy.PlacesSyncUtils.history.fetchVisitsForURL(fields.histUri)).map(
      visitKey
    )
  );
  const visits = fields.visits
    .filter(visit => knownTransitions.has(visit.type))
    .filter(visit => !existing.has(visitKey(visit)))
    .map(visit => ({
      date: lazy.PlacesSyncUtils.history.clampVisitDate(
        lazy.PlacesUtils.toDate(visit.date)
      ),
      transition: visit.type,
    }));
  if (!visits.length) {
    return null;
  }
  return { guid: fields.id, url: fields.histUri, title: fields.title, visits };
}

async function applyRecord({ id, fields }) {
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
    await lazy.PlacesUtils.history.insertMany([pageInfo]);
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

async function outgoingEntry(guid) {
  const info = await lazy.PlacesSyncUtils.history.fetchURLInfoForGuid(guid);
  if (!info) {
    return { id: guid, fields: { id: guid, deleted: true } };
  }
  const currentGuid =
    (await lazy.PlacesSyncUtils.history.fetchGuidForURL(info.url)) ?? guid;
  const visits = await lazy.PlacesSyncUtils.history.fetchVisitsForURL(info.url);
  return {
    id: currentGuid,
    fields: {
      id: currentGuid,
      histUri: info.url,
      title: info.title || "",
      visits,
    },
  };
}

export const HistoryEngine = {
  name: COLLECTION,

  startTracking() {
    PlacesObservers.addListener(OBSERVED_EVENTS, onPlacesEvents);
  },

  stopTracking() {
    PlacesObservers.removeListener(OBSERVED_EVENTS, onPlacesEvents);
  },

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    if (!sessionScanDone) {
      await scanVisitsSince(scanStartDate());
      sessionScanDone = true;
    }
    const { records, cursor } = await collection.pull(
      SyncSettings.cursor(COLLECTION),
      { excludeOwn: true }
    );
    await applyIncoming(records);
    const guids = [...changedGuids];
    const entries = [];
    for (const guid of guids) {
      entries.push(await outgoingEntry(guid));
    }
    const uploadStartedAt = Date.now();
    await collection.push(entries);
    for (const guid of guids) {
      changedGuids.delete(guid);
    }
    SyncSettings.storeJson(LAST_UPLOAD_SETTING, uploadStartedAt);
    SyncSettings.setCursor(COLLECTION, cursor);
    incomingGuids.clear();
  },
};
