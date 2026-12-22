import assert from "node:assert/strict";
import { test } from "node:test";

const SYNC = "moz-src:///browser/components/meliodassync/";
const crypto_ = await import(`${SYNC}SyncCrypto.sys.mjs`);
const { SyncClient } = await import(`${SYNC}SyncClient.sys.mjs`);
const { SyncedCollection } = await import(`${SYNC}SyncRecords.sys.mjs`);
const { UnreadableRecords } = await import(`${SYNC}UnreadableRecords.sys.mjs`);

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
  SyncClient.upload = async (name, records) => uploads.push({ name, records });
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
  const { payload: readable } = await collection.sealed({ id: "mine", fields: FIELDS });
  const { payload: foreign } = await otherKey.sealed({ id: "theirs", fields: FIELDS });
  SyncClient.fetchChanges = async () => ({
    cursor: 12,
    records: [
      { id: "theirs", cursor: 11, payload: foreign },
      { id: "torn", cursor: 11, payload: "AAAA" },
      { id: "mine", cursor: 12, payload: readable },
    ],
  });
  const uploads = [];
  SyncClient.upload = async (name, records) => uploads.push(...records);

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
  const { payload } = await collection.sealed({ id: "theirs", fields: FIELDS });
  SyncClient.fetchChanges = async () => ({
    cursor: 13,
    records: [{ id: "theirs", cursor: 13, payload }],
  });

  await collection.pull(12);

  assert.ok(!collection.isUnreadable("theirs"));
  assert.equal(UnreadableRecords.count(), 1);
});
