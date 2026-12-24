import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { noticeStore } from "moz-src:///browser/components/meliodassync/StoreIdentity.sys.mjs";
import {
  KEYS,
  STORE_FILE,
  STORE_ID,
  digestOf,
  numberedName,
  parsedName,
  readWhole,
} from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";
import { MissingObjects } from "moz-src:///browser/components/meliodassync/storage/MissingObjects.sys.mjs";
import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";
import { StorageReader } from "moz-src:///browser/components/meliodassync/storage/StorageReader.sys.mjs";
import {
  FORMAT,
  StorageSession,
  checkFormat,
  storeInside,
} from "moz-src:///browser/components/meliodassync/storage/StorageSession.sys.mjs";
import { tidy } from "moz-src:///browser/components/meliodassync/storage/StorageTidying.sys.mjs";
import {
  keepOutgoing,
  settleTies,
  writePending,
} from "moz-src:///browser/components/meliodassync/storage/StorageWriter.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SyncKeys: "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs",
  SyncPlace: "moz-src:///browser/components/meliodassync/SyncPlace.sys.mjs",
});

const DEVICES = "devices";
const READ_WITH_CHANGES = new Set(["pages", "editor-drafts"]);
const REMOVED = { deleted: true };
const ALREADY_STARTED = 409;
const WAITING_TOO_LONG_MS = 24 * 60 * 60 * 1000;
const STILL_WAITING =
  "changes from another device have not fully arrived for more than a day";

function encoded(content) {
  return new TextEncoder().encode(JSON.stringify(content));
}

function asServed({ id, payload, deleted, cursor, ...record }) {
  return {
    id,
    payload,
    deleted: Boolean(deleted),
    cursor,
    stored_at: Math.min(record.changed_at, Date.now()),
    is_contested: Boolean(record.is_contested),
  };
}

async function keyBundles(place, storeId) {
  const storage = storeInside(place, storeId);
  if (!(await checkFormat(storage))) {
    return [];
  }
  const names = await storage.list(KEYS);
  const files = names
    .map(parsedName)
    .filter(Boolean)
    .sort((one, two) => two.number - one.number);
  const bundles = [];
  for (const { name, number } of files) {
    const bytes = await readWhole(storage, KEYS, name);
    if (bytes) {
      const bundle = JSON.parse(new TextDecoder().decode(bytes));
      bundles.push({ ...bundle, storeId, number });
    }
  }
  return bundles;
}

async function isStarted(place) {
  for (const storeId of await storeIds(place)) {
    const storage = storeInside(place, storeId);
    const isEmpty =
      !(await storage.read(STORE_FILE)) && !(await storage.list(KEYS)).length;
    if (!isEmpty) {
      return true;
    }
  }
  return false;
}

async function storeIds(place) {
  return (await place.list("")).filter(name => STORE_ID.test(name));
}

async function writeKeyBundle(storage, bundle, number) {
  const bytes = encoded(bundle);
  const name = numberedName("key", number, await digestOf(bytes));
  await storage.create(`${KEYS}/${name}`, bytes);
  return name;
}

export const StorageClient = {
  session: null,
  isInRound: false,
  notices: [],
  busy: Promise.resolve(),

  inTurn(action) {
    const turn = this.busy.then(action);
    this.busy = turn.catch(() => null);
    return turn;
  },

  close() {
    this.session = null;
    this.isInRound = false;
    this.notices = [];
  },

  async leave() {
    await this.busy;
    this.close();
    await StorageIndex.clear();
  },

  async openSession() {
    const storeId = SyncSettings.placeStoreId;
    if (this.session?.storeId !== storeId) {
      const place = await lazy.SyncPlace.storage();
      const rootKey = await lazy.SyncKeys.rootKey();
      this.session = await StorageSession.open(place, storeId, rootKey);
    }
    return this.session;
  },

  beginRound() {
    return this.inTurn(async () => {
      await this.refresh();
      this.isInRound = true;
    });
  },

  finishRound() {
    this.isInRound = false;
    return this.inTurn(async () => {
      const session = await this.openSession();
      await writePending(session);
      await tidy(session);
    });
  },

  async refresh() {
    const session = await this.openSession();
    const tied = await new StorageReader(session).refresh();
    await settleTies(session, tied);
    await MissingObjects.serveArrived(session);
    const waitingSince = [
      await StorageReader.waitingSince(),
      await MissingObjects.oldestSince(),
    ];
    const isTooLong = waitingSince.some(
      since => since > 0 && Date.now() - since > WAITING_TOO_LONG_MS
    );
    this.notices = isTooLong ? [STILL_WAITING] : [];
  },

  async fetchChanges(collection, since, { excludeOwn = false } = {}) {
    const session = await this.openSession();
    const found = await StorageIndex.changes(collection, since, { excludeOwn });
    const records = [];
    const newest = await StorageIndex.newestCursor(collection);
    const missing = [];
    const cursor =
      newest > since
        ? newest
        : Math.min(since, await StorageIndex.lastCursor());
    for (const record of found) {
      const payload = READ_WITH_CHANGES.has(collection)
        ? await session.payloadOf(record)
        : record.payload;
      if (payload) {
        records.push(asServed({ ...record, payload }));
      } else {
        missing.push(record.id);
      }
    }
    if (missing.length) {
      await MissingObjects.note(collection, missing);
    }
    noticeStore({ store: session.identity, cursor }, since);
    return { records, cursor, time: Date.now() };
  },

  async findRecord(collection, recordId) {
    const records = await StorageIndex.records(collection, [recordId]);
    return records.get(recordId);
  },

  async fetchRecord(collection, recordId) {
    const session = await this.openSession();
    let record = await this.findRecord(collection, recordId);
    if (!record && !this.isInRound) {
      await this.inTurn(() => this.refresh());
      record = await this.findRecord(collection, recordId);
    }
    if (!record) {
      return null;
    }
    const payload = await session.payloadOf(record);
    if (payload === null) {
      throw new Error("this item has not arrived from the other device yet");
    }
    return asServed({ ...record, payload });
  },

  async upload(collection, records, { seenCursor = null } = {}) {
    await this.inTurn(async () => {
      const session = await this.openSession();
      await keepOutgoing(session, collection, records, seenCursor);
      if (!this.isInRound) {
        await writePending(session);
      }
    });
    return { time: Date.now() };
  },

  async fetchKeyBundles() {
    const place = await lazy.SyncPlace.storage();
    const bundles = [];
    for (const storeId of await storeIds(place)) {
      bundles.push(...(await keyBundles(place, storeId)));
    }
    return bundles;
  },

  async useKeyBundle({ storeId }) {
    SyncSettings.placeStoreId = storeId;
  },

  async storeKeyBundle({ replace: _replace, ...bundle }, replace) {
    if (replace) {
      await this.replaceKeyBundle(bundle);
      return;
    }
    const place = await lazy.SyncPlace.storage();
    if (await isStarted(place)) {
      throw Object.assign(
        new Error("synced data is already there or still arriving"),
        { status: ALREADY_STARTED }
      );
    }
    const storeId = crypto.randomUUID();
    const storage = storeInside(place, storeId);
    const keyName = await writeKeyBundle(storage, bundle, 1);
    try {
      await storage.create(STORE_FILE, encoded({ format: FORMAT }));
    } catch (error) {
      await storage.remove([`${KEYS}/${keyName}`]).catch(console.warn);
      throw error;
    }
    SyncSettings.placeStoreId = storeId;
  },

  async replaceKeyBundle(bundle) {
    const place = await lazy.SyncPlace.storage();
    const { placeStoreId } = SyncSettings;
    const storage = storeInside(place, placeStoreId);
    const [current] = await keyBundles(place, placeStoreId);
    const number = (current?.number ?? 0) + 1;
    await writeKeyBundle(storage, bundle, number);
    const older = (await storage.list(KEYS)).filter(
      name => parsedName(name)?.number < number
    );
    await storage.remove(older.map(other => `${KEYS}/${other}`));
  },

  registerDevice(sealedDetails) {
    return this.upload(DEVICES, [
      { id: SyncSettings.deviceId, payload: sealedDetails },
    ]);
  },

  async listDevices() {
    const devices = await StorageIndex.changes(DEVICES, 0);
    return devices
      .filter(({ deleted }) => !deleted)
      .map(({ id, payload, changed_at: changedAt }) => ({
        id,
        name: payload,
        platform: "",
        last_seen: new Date(changedAt).toISOString(),
      }));
  },

  async removeDevice(deviceId) {
    const session = await this.openSession();
    const cipher = await session.cipher(DEVICES);
    const payload = await cipher.seal(deviceId, REMOVED);
    await this.upload(DEVICES, [{ id: deviceId, payload, deleted: true }]);
  },
};
