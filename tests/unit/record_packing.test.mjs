import assert from "node:assert/strict";
import { test } from "node:test";

const SYNC = "moz-src:///browser/components/meliodassync/";
const crypto_ = await import(`${SYNC}SyncCrypto.sys.mjs`);
const { SyncClient } = await import(`${SYNC}SyncClient.sys.mjs`);
const { SyncedCollection } = await import(`${SYNC}SyncRecords.sys.mjs`);
const { UnreadableRecords } = await import(`${SYNC}UnreadableRecords.sys.mjs`);

const { RecordVersions } = await import(`${SYNC}RecordVersions.sys.mjs`);

const versions = new Map();
const versionKey = (collection, id) => `${collection}/${id}`;
RecordVersions.known = async (collection, ids) =>
  new Map(
    ids
      .filter(id => versions.has(versionKey(collection, id)))
      .map(id => [id, versions.get(versionKey(collection, id))])
  );
RecordVersions.note = async (collection, records) =>
  records.forEach(({ id, version }) =>
    versions.set(versionKey(collection, id), version)
  );
UnreadableRecords.loading = Promise.resolve();
UnreadableRecords.save = async () => {};

const ROOT_KEY = new Uint8Array(32).fill(7);
const FIELDS = { title: "Ferry timetable", visits: [1, 2] };

test("a record opens only under its own name and collection", async () => {
  const notes = await crypto_.CollectionCipher.create(ROOT_KEY, "bookmarks");
  const sealed = await notes.seal("one", FIELDS);
  assert.ok(!atob(sealed.replaceAll("-", "+").replaceAll("_", "/")).includes("Ferry"));
  assert.deepEqual(await notes.open("one", sealed), FIELDS);
  await assert.rejects(notes.open("two", sealed));
  const history = await crypto_.CollectionCipher.create(ROOT_KEY, "history");
  await assert.rejects(history.open("one", sealed));
});

test("the same record is sealed differently each time", async () => {
  const notes = await crypto_.CollectionCipher.create(ROOT_KEY, "bookmarks");
  assert.notEqual(
    await notes.seal("one", FIELDS),
    await notes.seal("one", FIELDS)
  );
});

test("uploads carry ids, sealed payloads and removal marks only", async () => {
  const uploads = [];
  SyncClient.upload = async (name, records) => {
    uploads.push({ name, records });
    return { time: 1 };
  };
  const collection = await SyncedCollection.open(ROOT_KEY, "bookmarks");
  await collection.push([
    { id: "one", fields: FIELDS },
    { id: "gone", fields: { deleted: true } },
  ]);
  await collection.push([]);

  assert.equal(uploads.length, 1);
  assert.deepEqual(
    uploads[0].records.map(record => [Object.keys(record), record.deleted]),
    [
      [["id", "payload", "deleted"], false],
      [["id", "payload", "deleted"], true],
    ]
  );
  assert.ok(!JSON.stringify(uploads).includes("Ferry"));
});

test("the recovery key unwraps the root key, a wrong one does not", async () => {
  const recovery = new Uint8Array(32).fill(3);
  const bundle = await crypto_.wrapRootKey(ROOT_KEY, recovery);
  const typed = crypto_.encodeRecoveryKey(recovery).toLowerCase();
  const decoded = crypto_.decodeRecoveryKey(` ${typed} `, 32);

  assert.deepEqual(await crypto_.unwrapRootKey(bundle, decoded), ROOT_KEY);
  await assert.rejects(
    crypto_.unwrapRootKey(bundle, new Uint8Array(32).fill(4))
  );
  assert.throws(() => crypto_.decodeRecoveryKey("ABCD", 32));
});

test("a record that cannot be opened is skipped, counted and left alone", async () => {
  const collection = await SyncedCollection.open(ROOT_KEY, "prefs");
  const otherKey = await SyncedCollection.open(new Uint8Array(32).fill(9), "prefs");
  const [{ payload: readable }] = await collection.sealed([
    { id: "mine", fields: FIELDS },
  ]);
  const [{ payload: foreign }] = await otherKey.sealed([
    { id: "theirs", fields: FIELDS },
  ]);
  SyncClient.fetchChanges = async () => ({
    cursor: 12,
    records: [
      { id: "theirs", cursor: 11, payload: foreign },
      { id: "torn", cursor: 11, payload: "AAAA" },
      { id: "mine", cursor: 12, payload: readable },
    ],
  });
  const uploads = [];
  SyncClient.upload = async (name, records) => {
    uploads.push(...records);
    return { time: 1 };
  };

  const pulled = await collection.pull(0);
  await collection.push([
    { id: "theirs", fields: FIELDS },
    { id: "mine", fields: FIELDS },
  ]);

  assert.deepEqual(pulled.records.map(record => record.id), ["mine"]);
  assert.equal(pulled.cursor, 12);
  assert.equal(pulled.unreadable, 2);
  assert.equal(UnreadableRecords.count(), 2);
  assert.deepEqual(uploads.map(record => record.id), ["mine"]);
});

test("a record that becomes readable again is no longer counted", async () => {
  const collection = await SyncedCollection.open(ROOT_KEY, "prefs");
  const [{ payload }] = await collection.sealed([
    { id: "theirs", fields: FIELDS },
  ]);
  SyncClient.fetchChanges = async () => ({
    cursor: 13,
    records: [{ id: "theirs", cursor: 13, payload }],
  });

  await collection.pull(12);

  assert.ok(!collection.isUnreadable("theirs"));
  assert.equal(UnreadableRecords.count(), 1);
});

function payloadBytes(payload) {
  return Uint8Array.fromBase64(payload, { alphabet: "base64url" }).length;
}

test("sealed sizes only show a rounded size", async () => {
  const notes = await crypto_.CollectionCipher.create(ROOT_KEY, "history");
  const overhead = 12 + 16;
  const sizes = [];
  for (const length of [0, 100, 300, 3000, 4080, 5000, 9000]) {
    const sealed = await notes.seal("one", "x".repeat(length));
    assert.equal(await notes.open("one", sealed), "x".repeat(length));
    sizes.push(payloadBytes(sealed) - overhead);
  }
  assert.deepEqual(sizes, [256, 256, 512, 4096, 4096, 8192, 12288]);
});

test("an older copy is refused, the same or a newer one is taken", async () => {
  const writer = await SyncedCollection.open(ROOT_KEY, "tabs");
  const copies = [];
  SyncClient.upload = async (_name, [record]) => {
    copies.push(record);
    return { time: 1 };
  };
  for (const title of ["first", "second", "third"]) {
    await writer.push([{ id: "device", fields: { title } }]);
  }
  versions.clear();
  const reader = await SyncedCollection.open(ROOT_KEY, "tabs");
  const pulledTitles = async copy => {
    SyncClient.fetchChanges = async () => ({ cursor: 1, records: [copy] });
    const { records, idsOnServer } = await reader.pull(0);
    assert.deepEqual(idsOnServer, ["device"]);
    await reader.keepVersions();
    return records.map(({ fields }) => fields.title);
  };

  assert.deepEqual(await pulledTitles(copies[1]), ["second"]);
  assert.deepEqual(await pulledTitles(copies[0]), []);
  assert.equal(RecordVersions.outdatedCount(), 1);
  assert.deepEqual(await pulledTitles(copies[1]), ["second"]);
  assert.deepEqual(await pulledTitles(copies[2]), ["third"]);
});

test("the version decides first and the clock only breaks ties", async () => {
  const { isRemoteChosen, settledTime } = await import(
    `${SYNC}RecordOrder.sys.mjs`
  );
  const chosen = (version, knownVersion, isEdited, localTime, remoteTime) =>
    isRemoteChosen(
      { version, knownVersion },
      { isEdited, localTime, remoteTime }
    );
  assert.equal(chosen(6, 4, true, 900, 100), true);
  assert.equal(chosen(5, 4, true, 900, 100), false);
  assert.equal(chosen(5, 4, true, 100, 900), true);
  assert.equal(chosen(5, 4, false, 900, 100), true);
  assert.equal(chosen(4, 4, true, 100, 900), false);
  assert.equal(chosen(3, undefined, true, 100, 900), true);
  assert.equal(chosen(3, undefined, true, 900, 100), false);

  const now = 1_000_000_000;
  const day = 24 * 60 * 60 * 1000;
  assert.equal(settledTime(now + 2 * day, now), now);
  assert.equal(settledTime(now + day / 2, now), now + day / 2);
  assert.equal(settledTime(undefined, now), 0);
});
