import { CHANGES } from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";
import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";

const PART_BYTES = 900 * 1024;
const RECORD_DETAILS_BYTES = 200;
const LARGE_COLLECTIONS = new Set([
  "pages",
  "page-pictures",
  "parked-contents",
  "editor-drafts",
]);
const TOO_LARGE = 422;
const MAX_PAYLOAD_LENGTH = 256 * 1024;
const MAX_LARGE_PAYLOAD_LENGTH = 1024 * 1024;

function checkSize(collection, { payload }) {
  const limit = LARGE_COLLECTIONS.has(collection)
    ? MAX_LARGE_PAYLOAD_LENGTH
    : MAX_PAYLOAD_LENGTH;
  if (payload.length > limit) {
    throw Object.assign(new Error("a synced item is too large"), {
      status: TOO_LARGE,
    });
  }
}

export function writtenRecord(record) {
  const { collection, id, payload, object, deleted, version } = record;
  return {
    collection,
    id,
    payload,
    object,
    deleted,
    version,
    changed_at: record.changed_at,
  };
}

export function parts(records) {
  const found = [[]];
  let bytes = 0;
  for (const record of records) {
    const recordBytes = record.payload.length + RECORD_DETAILS_BYTES;
    if (bytes > 0 && bytes + recordBytes > PART_BYTES) {
      found.push([]);
      bytes = 0;
    }
    found.at(-1).push(record);
    bytes += recordBytes;
  }
  return found;
}

async function sealedAgain(session, { collection, id, payload }, version) {
  const cipher = await session.cipher(collection);
  const content = await cipher.open(id, payload);
  return cipher.seal(id, { ...content, version });
}

async function versionOf(session, collection, { id, payload }) {
  const cipher = await session.cipher(collection);
  const { version = 0 } = await cipher.open(id, payload);
  return version;
}

async function stored(session, record) {
  const isObject = LARGE_COLLECTIONS.has(record.collection) && !record.deleted;
  return {
    ...record,
    payload: isObject ? "" : record.payload,
    object: isObject ? await session.writeObject(record.payload) : "",
    writer: session.deviceId,
    sequence: 0,
  };
}

async function prepared(session, collection, record, current) {
  checkSize(collection, record);
  const { id, deleted } = record;
  const version = await versionOf(session, collection, record);
  const newest = current?.version ?? 0;
  const isNewer = version > newest;
  return stored(session, {
    collection,
    id,
    payload: isNewer
      ? record.payload
      : await sealedAgain(session, { collection, ...record }, newest + 1),
    deleted: Number(Boolean(deleted)),
    version: isNewer ? version : newest + 1,
    changed_at: Date.now(),
    is_own: 1,
    is_contested: 0,
  });
}

export async function keepOutgoing(session, collection, records, seenCursor) {
  const current = await StorageIndex.records(
    collection,
    records.map(({ id }) => id)
  );
  const hasChanged =
    seenCursor !== null &&
    [...current.values()].some(({ cursor }) => cursor > seenCursor);
  if (hasChanged) {
    throw Object.assign(new Error("the synced data changed meanwhile"), {
      status: 409,
    });
  }
  const outgoing = [];
  for (const record of records) {
    outgoing.push(
      await prepared(session, collection, record, current.get(record.id))
    );
  }
  await StorageIndex.keep(outgoing);
}

async function openable(session, record) {
  const payload = await session.payloadOf(record);
  const isOpenable =
    payload &&
    (await versionOf(session, record.collection, { ...record, payload }).then(
      () => true,
      () => false
    ));
  return isOpenable ? payload : null;
}

export async function settleTies(session, tied) {
  for (const { collection, id, version, writer } of tied) {
    const record = (await StorageIndex.records(collection, [id])).get(id);
    const isCurrent = record.version === version && record.writer === writer;
    const payload = isCurrent ? await openable(session, record) : null;
    if (payload) {
      const settled = await stored(session, {
        ...record,
        payload: await sealedAgain(
          session,
          { ...record, payload },
          version + 1
        ),
        version: version + 1,
        is_own: 0,
        is_contested: 1,
      });
      await StorageIndex.keep([settled]);
    }
  }
}

export async function writePending(session) {
  const pending = await StorageIndex.pending();
  if (!pending.length) {
    return;
  }
  const { read } = await StorageIndex.sequences();
  const { deviceId } = session;
  const allParts = parts(pending);
  let number = read[deviceId] ?? 0;
  for (const part of allParts) {
    number += 1;
    await session.write(CHANGES, number, {
      known: read,
      isLast: part === allParts.at(-1),
      records: part.map(writtenRecord),
    });
    await StorageIndex.together(async () => {
      await StorageIndex.markWritten(
        part.map(({ cursor }) => cursor),
        number
      );
      await StorageIndex.noteSequences("sequence", { [deviceId]: number });
    });
  }
}
