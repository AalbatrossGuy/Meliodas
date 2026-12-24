import { ParkedTabs } from "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs";
import { SyncKeys } from "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs";
import { SyncPlace } from "moz-src:///browser/components/meliodassync/SyncPlace.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const SUMMARIES = "parked-tabs";
const CONTENTS = "parked-contents";
const CURSOR_NAME = "parkedTabs";
const REMOVED = { deleted: true };

function signInId(id) {
  return `${id}.sign-in`;
}

function open(rootKey, name) {
  return SyncedCollection.open(rootKey, name);
}

async function storeSafely(collection, id, fields) {
  await collection.push([{ id, fields }]);
  const stored = await collection.fetch(id);
  if (JSON.stringify(stored) !== JSON.stringify(fields)) {
    throw new Error("parking-not-stored");
  }
}

async function fetchFields(id) {
  const contents = await open(await SyncKeys.rootKey(), CONTENTS);
  const fields = await contents.fetch(id);
  return fields?.deleted ? null : fields;
}

async function removeExpiredSignIns(contents) {
  const expired = ParkedTabs.list().filter(hasExpiredSignIn);
  await contents.push(
    expired.map(({ id }) => ({ id: signInId(id), fields: REMOVED }))
  );
  for (const { id } of expired) {
    await ParkedTabs.change(id, { signInExpiresAt: 0 });
  }
}

function hasExpiredSignIn({ signInExpiresAt }) {
  return Boolean(signInExpiresAt) && signInExpiresAt < Date.now();
}

export const ParkingEngine = {
  name: "parked tabs",
  collections: [SUMMARIES, CONTENTS],

  async hasPending() {
    await ParkedTabs.init();
    return (
      ParkedTabs.unsynced().length > 0 ||
      ParkedTabs.list().some(hasExpiredSignIn)
    );
  },

  async isReady() {
    return (
      SyncSettings.isConfigured &&
      (await SyncPlace.isConnected()) &&
      (await SyncKeys.hasLocalRootKey())
    );
  },

  async sync(rootKey) {
    await ParkedTabs.init();
    const summaries = await open(rootKey, SUMMARIES);
    const since = SyncSettings.cursor(CURSOR_NAME);
    const changes = await summaries.pull(since);
    if (!changes) {
      return;
    }
    if (changes.records.length || since === 0) {
      await ParkedTabs.applyRemote(changes.records, {
        idsOnServer: since === 0 ? changes.idsOnServer : null,
      });
    }
    await summaries.keepCursor(CURSOR_NAME);
    const contents = await open(rootKey, CONTENTS);
    await removeExpiredSignIns(contents);
    const outgoing = ParkedTabs.unsynced();
    if (!outgoing.length) {
      return;
    }
    const removed = outgoing.filter(({ isRemoved }) => isRemoved);
    await contents.push(
      removed
        .flatMap(({ id }) => [id, signInId(id)])
        .map(id => ({ id, fields: REMOVED }))
    );
    await summaries.push(
      outgoing.map(tab => ({
        id: tab.id,
        fields: tab.isRemoved ? REMOVED : ParkedTabs.toSync(tab),
      }))
    );
    await ParkedTabs.markSynced(outgoing);
  },

  async store(tab, tabContents, signIn) {
    const rootKey = await SyncKeys.rootKey();
    const contents = await open(rootKey, CONTENTS);
    await storeSafely(contents, tab.id, tabContents);
    if (signIn) {
      await storeSafely(contents, signInId(tab.id), signIn);
    }
    const summaries = await open(rootKey, SUMMARIES);
    await storeSafely(summaries, tab.id, ParkedTabs.toSync(tab));
    await ParkedTabs.add(tab);
  },

  async discard(id) {
    const rootKey = await SyncKeys.rootKey();
    const contents = await open(rootKey, CONTENTS);
    await contents.push(
      [id, signInId(id)].map(recordId => ({ id: recordId, fields: REMOVED }))
    );
    const summaries = await open(rootKey, SUMMARIES);
    await summaries.push([{ id, fields: REMOVED }]);
  },

  fetchContents(id) {
    return fetchFields(id);
  },

  fetchSignIn(id) {
    return fetchFields(signInId(id));
  },
};
