import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesSyncUtils: "resource://gre/modules/PlacesSyncUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const COLLECTION = "history";
const FIRST_SYNC_DAYS = 30;
const FIRST_SYNC_LIMIT = 5000;
const OBSERVED_EVENTS = ["page-visited", "page-removed"];

const changedGuids = new Set();
const incomingGuids = new Set();

function onPlacesEvents(events) {
  for (const event of events) {
    const ownChange = incomingGuids.has(event.pageGuid);
    if (!ownChange && !event.hidden && event.pageGuid) {
      changedGuids.add(event.pageGuid);
    }
  }
}

async function collectFirstSyncGuids() {
  const since = new Date(Date.now() - FIRST_SYNC_DAYS * 24 * 60 * 60 * 1000);
  const urls = await lazy.PlacesSyncUtils.history.getAllURLs({
    since,
    limit: FIRST_SYNC_LIMIT,
  });
  for (const url of urls) {
    const guid = await lazy.PlacesSyncUtils.history.fetchGuidForURL(url);
    if (guid) {
      changedGuids.add(guid);
    }
  }
}

function visitKey(visit) {
  return `${visit.date}:${visit.type}`;
}

async function toPageInfo(data) {
  const knownTransitions = new Set(
    Object.values(lazy.PlacesUtils.history.TRANSITIONS)
  );
  const existing = new Set(
    (await lazy.PlacesSyncUtils.history.fetchVisitsForURL(data.histUri)).map(
      visitKey
    )
  );
  const visits = data.visits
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
  return { guid: data.id, url: data.histUri, title: data.title, visits };
}

async function applyIncoming(records) {
  const pageInfos = [];
  for (const { id, data } of records) {
    incomingGuids.add(id);
    if (data.deleted) {
      await lazy.PlacesUtils.history.remove(id).catch(() => {});
      continue;
    }
    const pageInfo = await toPageInfo(data);
    if (pageInfo) {
      pageInfos.push(pageInfo);
    }
  }
  if (pageInfos.length) {
    await lazy.PlacesUtils.history.insertMany(pageInfos).catch(() => {});
  }
}

async function outgoingEntry(guid) {
  const info = await lazy.PlacesSyncUtils.history.fetchURLInfoForGuid(guid);
  if (!info) {
    return { id: guid, data: { id: guid, deleted: true } };
  }
  const visits = await lazy.PlacesSyncUtils.history.fetchVisitsForURL(info.url);
  return {
    id: guid,
    data: { id: guid, histUri: info.url, title: info.title || "", visits },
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
    const since = SyncSettings.cursor(COLLECTION);
    if (since === 0) {
      await collectFirstSyncGuids();
    }
    const { records, cursor } = await collection.pull(since);
    await applyIncoming(records);
    const guids = [...changedGuids];
    changedGuids.clear();
    const entries = [];
    for (const guid of guids) {
      entries.push(await outgoingEntry(guid));
    }
    await collection.push(entries);
    SyncSettings.setCursor(COLLECTION, cursor);
    incomingGuids.clear();
  },
};
