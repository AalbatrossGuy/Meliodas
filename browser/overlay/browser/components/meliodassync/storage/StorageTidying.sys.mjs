import {
  CHANGES,
  OBJECTS,
  SNAPSHOTS,
  parsedName,
} from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";
import { ATTEMPTS } from "moz-src:///browser/components/meliodassync/storage/StorageSession.sys.mjs";
import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";
import {
  NEEDS_SNAPSHOT,
  snapshotNumber,
  snapshotPartNumber,
} from "moz-src:///browser/components/meliodassync/storage/StorageReader.sys.mjs";
import {
  parts,
  writtenRecord,
} from "moz-src:///browser/components/meliodassync/storage/StorageWriter.sys.mjs";

const PREF_ROOT = "meliodas.syncStorage.";
const DEFAULT_FILES_BEFORE_TIDYING = 200;
const DEFAULT_WAIT_HOURS = 72;
const HOUR_MS = 60 * 60 * 1000;
const SNAPSHOT = "snapshot";
const LAST_SNAPSHOT_NUMBER = "lastSnapshotNumber";
const RECORDS_AT_ONCE = 500;

function numberPref(name, fallback) {
  return Services.prefs.getIntPref(PREF_ROOT + name, fallback);
}

function paths(folder, names) {
  return names.map(name => `${folder}/${name}`);
}

async function* snapshotParts() {
  let after = 0;
  let records = [];
  while ((records = await StorageIndex.written(after, RECORDS_AT_ONCE)).length) {
    after = records.at(-1).cursor;
    yield* parts(records);
  }
}

async function ownNames(session, folder) {
  const names = [...(await StorageIndex.fileNames(folder))];
  return names.filter(name => name.startsWith(`${session.deviceId}.`));
}

async function writeSnapshot(session) {
  const { read } = await StorageIndex.sequences();
  const number = Number(await StorageIndex.setting(LAST_SNAPSHOT_NUMBER)) + 1;
  await StorageIndex.setSetting(LAST_SNAPSHOT_NUMBER, number);
  const names = [];
  let part = [];
  const write = (records, isLast) =>
    session.write(SNAPSHOTS, snapshotPartNumber(number, names.length + 1), {
      known: read,
      isLast,
      records: records.map(record => ({
        ...writtenRecord(record),
        writer: record.writer,
        sequence: record.sequence,
      })),
    });
  for await (const next of snapshotParts()) {
    if (part.length) {
      names.push(await write(part, false));
    }
    part = next;
  }
  names.push(await write(part, true));
  const snapshot = { number, names, at: Date.now(), covered: read };
  if (await isStored(session, snapshot)) {
    await announceTidying(session, read);
    await StorageIndex.setSetting(NEEDS_SNAPSHOT, "");
    await StorageIndex.setSetting(SNAPSHOT, JSON.stringify(snapshot));
  }
}

async function announceTidying(session, covered) {
  const { deviceId } = session;
  const tidied = covered[deviceId] ?? 0;
  const number = tidied + 1;
  await session.write(CHANGES, number, {
    known: covered,
    isLast: true,
    records: [],
    tidied,
  });
  await StorageIndex.noteSequences("sequence", { [deviceId]: number });
  await StorageIndex.noteSequences("tidied", { [deviceId]: tidied });
}

async function isStored(session, { names }) {
  for (const name of names) {
    if (!(await session.contents(SNAPSHOTS, parsedName(name)))) {
      return false;
    }
  }
  return true;
}

async function removeOwn(session, folder, names) {
  if (!names.length) {
    return;
  }
  await session.storage.remove(paths(folder, names));
  await StorageIndex.forgetFiles(folder, names);
}

async function removeCovered(session, snapshot, waitMs) {
  const { deviceId } = session;
  const tidied = snapshot.covered[deviceId] ?? 0;
  await StorageIndex.setSetting(SNAPSHOT, "");
  const changes = await ownNames(session, CHANGES);
  const snapshots = await ownNames(session, SNAPSHOTS);
  const covered = changes.filter(name => parsedName(name).number <= tidied);
  await removeOwn(session, CHANGES, covered);
  await StorageIndex.forgetFiles(ATTEMPTS, covered);
  await removeOwn(
    session,
    SNAPSHOTS,
    snapshots.filter(
      name => snapshotNumber(parsedName(name)) < snapshot.number
    )
  );
  await removeOwn(
    session,
    OBJECTS,
    await StorageIndex.unusedObjects(deviceId, Date.now() - waitMs)
  );
}

export async function tidy(session) {
  const waitMs = numberPref("tidyingWaitHours", DEFAULT_WAIT_HOURS) * HOUR_MS;
  const saved = await StorageIndex.setting(SNAPSHOT);
  const snapshot = saved ? JSON.parse(saved) : null;
  const isDue = snapshot && Date.now() - snapshot.at >= waitMs;
  if (isDue && (await isStored(session, snapshot))) {
    await removeCovered(session, snapshot, waitMs);
    return;
  }
  const { length: changeCount } = await ownNames(session, CHANGES);
  const isCrowded =
    changeCount >=
    numberPref("filesBeforeTidying", DEFAULT_FILES_BEFORE_TIDYING);
  const needsSnapshot = await StorageIndex.setting(NEEDS_SNAPSHOT);
  if (needsSnapshot || isDue || (isCrowded && !snapshot)) {
    await writeSnapshot(session);
  }
}
