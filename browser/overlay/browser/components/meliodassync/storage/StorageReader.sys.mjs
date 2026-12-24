import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import {
  CHANGES,
  SNAPSHOTS,
} from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";
import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";
import { mergeRecords } from "moz-src:///browser/components/meliodassync/storage/StorageMerge.sys.mjs";
import {
  ATTEMPTS,
  checkFormat,
} from "moz-src:///browser/components/meliodassync/storage/StorageSession.sys.mjs";
import { writePending } from "moz-src:///browser/components/meliodassync/storage/StorageWriter.sys.mjs";
import {
  soundChanges,
  soundSnapshot,
} from "moz-src:///browser/components/meliodassync/storage/StorageShape.sys.mjs";

const FILES_AT_ONCE = 8;
const FEWEST_LOST_FILES = 3;
const PARTS_PER_SNAPSHOT = 1000;
const WAITING_SINCE = "waitingSince";
export const NEEDS_SNAPSHOT = "needsSnapshot";
export const LOST_FILES =
  "most synced files are gone from the storage; nothing was removed on this device";

export function snapshotNumber({ number }) {
  return Math.floor(number / PARTS_PER_SNAPSHOT);
}

export function snapshotPartNumber(snapshot, part) {
  return snapshot * PARTS_PER_SNAPSHOT + part;
}

function isKnown(known, read) {
  return Object.entries(known).every(
    ([device, sequence]) => (read[device] ?? 0) >= sequence
  );
}

function coveredNames(listed, known) {
  const sameNumber = Map.groupBy(
    listed.filter(({ owner, number }) => number <= (known[owner] ?? 0)),
    ({ owner, number }) => `${owner}.${number}`
  );
  return [...sameNumber.values()]
    .filter(files => files.length === 1)
    .map(([{ name }]) => name);
}

export class StorageReader {
  constructor(session) {
    this.session = session;
    this.loaded = new Map();
    this.tied = [];
  }

  async writeLeftovers() {
    if ((await StorageIndex.pending()).length) {
      if (!(await checkFormat(this.session.storage))) {
        throw new Error(LOST_FILES);
      }
      await this.noticeCopiedProfile(await this.session.files(CHANGES));
      await writePending(this.session);
    }
  }

  async refresh() {
    await this.writeLeftovers();
    const listed = await this.session.files(CHANGES);
    await this.noticeCopiedProfile(listed);
    let unread = await this.unreadFiles(listed);
    if (unread.length && !(await checkFormat(this.session.storage))) {
      throw new Error(LOST_FILES);
    }
    const { read } = await StorageIndex.sequences();
    if (unread.length && !Object.keys(read).length) {
      await this.readSnapshot(listed);
      unread = await this.unreadFiles(listed);
    }
    while (unread.length && (await this.readSome(unread, listed))) {
      unread = await this.unreadFiles(listed);
    }
    await this.noticeLosses(listed);
    await this.noteWaiting(unread.length > 0);
    return this.tied;
  }

  async unreadFiles(listed) {
    const noted = await StorageIndex.fileNames(CHANGES);
    return listed.filter(({ name }) => !noted.has(name));
  }

  async noticeLosses(listed) {
    const names = new Set(listed.map(({ name }) => name));
    const { tidied } = await StorageIndex.sequences();
    const noted = [...(await StorageIndex.fileNames(CHANGES))];
    const gone = noted.filter(name => !names.has(name));
    if (!gone.length) {
      return;
    }
    const isExpected = name => {
      const [owner, number] = name.split(".");
      return Number(number) <= (tidied[owner] ?? 0);
    };
    const lost = gone.filter(name => !isExpected(name));
    const isMost =
      lost.length >= FEWEST_LOST_FILES && lost.length * 2 >= noted.length;
    if (lost.length && (isMost || !(await checkFormat(this.session.storage)))) {
      throw new Error(LOST_FILES);
    }
    if (lost.length) {
      await StorageIndex.setSetting(NEEDS_SNAPSHOT, "yes");
    }
    await StorageIndex.forgetFiles(CHANGES, gone);
  }

  async noticeCopiedProfile(listed) {
    const own = listed
      .filter(({ owner }) => owner === this.session.deviceId)
      .map(({ name }) => name);
    const attempts = await StorageIndex.fileNames(ATTEMPTS);
    if (own.every(name => attempts.has(name))) {
      await StorageIndex.noteFiles(CHANGES, own);
      return;
    }
    SyncSettings.renewDeviceId();
  }

  readable(unread, read) {
    const files = [];
    for (const [owner, owned] of Map.groupBy(unread, file => file.owner)) {
      let next = (read[owner] ?? 0) + 1;
      let room = FILES_AT_ONCE;
      for (const file of owned.sort((one, two) => one.number - two.number)) {
        const isLoaded = this.loaded.has(file.name);
        if (file.number > next || (!isLoaded && room === 0)) {
          break;
        }
        room -= isLoaded ? 0 : 1;
        next = Math.max(next, file.number + 1);
        files.push(file);
      }
    }
    return files;
  }

  async load(files) {
    const missing = files.filter(({ name }) => !this.loaded.has(name));
    const contents = await Promise.all(
      missing.map(file => this.session.contents(CHANGES, file))
    );
    const arrived = missing.filter((file, index) => contents[index]);
    contents
      .filter(Boolean)
      .forEach((content, index) =>
        this.loaded.set(
          arrived[index].name,
          soundChanges(content, arrived[index])
        )
      );
    return arrived.length;
  }

  async readSome(unread, listed) {
    const { read } = await StorageIndex.sequences();
    const files = this.readable(unread, read);
    const arrived = await this.load(files);
    let merged = 0;
    for (const owned of Map.groupBy(files, file => file.owner).values()) {
      merged += await this.mergeOwned(owned);
    }
    return arrived > 0 || merged > 0 || this.readSnapshot(listed);
  }

  async mergeOwned(files) {
    const { read } = await StorageIndex.sequences();
    const [{ owner }] = files;
    const isReady = ({ name }) => {
      const content = this.loaded.get(name);
      return content && isKnown({ ...content.known, [owner]: 0 }, read);
    };
    const newest = read[owner] ?? 0;
    const late = files.filter(({ number }) => number <= newest);
    const ready = late.filter(isReady);
    const batch = [];
    const following = Map.groupBy(
      files.slice(late.length),
      ({ number }) => number
    );
    for (const sameNumber of following.values()) {
      const usable = sameNumber.filter(isReady);
      if (!usable.length) {
        break;
      }
      batch.push(...usable);
      if (usable.some(({ name }) => this.loaded.get(name).isLast)) {
        ready.push(...batch.splice(0));
      }
    }
    await this.merge(ready);
    return ready.length;
  }

  async merge(files) {
    if (!files.length) {
      return;
    }
    await StorageIndex.together(async () => {
      for (const file of files) {
        const { known, tidied, records } = this.loaded.get(file.name);
        await this.keep(records, known);
        await StorageIndex.noteSequences("sequence", {
          [file.owner]: file.number,
        });
        if (tidied) {
          await StorageIndex.noteSequences("tidied", { [file.owner]: tidied });
        }
      }
      await StorageIndex.noteFiles(
        CHANGES,
        files.map(({ name }) => name)
      );
    });
    files.forEach(({ name }) => this.loaded.delete(name));
  }

  async keep(records, known) {
    this.tied.push(...(await mergeRecords(records, known)));
  }

  async readSnapshot(listed) {
    const noted = await StorageIndex.fileNames(SNAPSHOTS);
    const files = await this.session.files(SNAPSHOTS);
    const unread = files.filter(({ name }) => !noted.has(name));
    const snapshots = [
      ...Map.groupBy(
        unread,
        file => `${file.owner}.${snapshotNumber(file)}`
      ).values(),
    ].sort((one, two) => snapshotNumber(two[0]) - snapshotNumber(one[0]));
    for (const parts of snapshots) {
      if (await this.mergeSnapshot(parts, listed)) {
        return true;
      }
    }
    return false;
  }

  async mergeSnapshot(parts, listed) {
    parts.sort((one, two) => one.number - two.number);
    const contents = [];
    for (const part of parts) {
      const content = await this.session.contents(SNAPSHOTS, part);
      contents.push(content && soundSnapshot(content));
    }
    const isWhole =
      contents.every(Boolean) &&
      contents.at(-1).isLast &&
      parts[0].number === snapshotPartNumber(snapshotNumber(parts[0]), 1) &&
      parts.at(-1).number - parts[0].number === parts.length - 1;
    if (!isWhole) {
      return false;
    }
    const { known } = contents[0];
    const { read } = await StorageIndex.sequences();
    const isUseful = !isKnown(known, read);
    await StorageIndex.together(async () => {
      if (isUseful) {
        for (const { records } of contents) {
          await this.keep(records, {});
        }
        await StorageIndex.noteSequences("sequence", known);
      }
      const names = parts.map(({ name }) => name);
      await StorageIndex.noteFiles(SNAPSHOTS, names);
    });
    if (isUseful) {
      await StorageIndex.noteFiles(CHANGES, coveredNames(listed, known));
    }
    return isUseful;
  }

  async noteWaiting(isWaiting) {
    const since = Number(await StorageIndex.setting(WAITING_SINCE));
    if (isWaiting !== Boolean(since)) {
      await StorageIndex.setSetting(WAITING_SINCE, isWaiting ? Date.now() : 0);
    }
  }

  static async waitingSince() {
    return Number(await StorageIndex.setting(WAITING_SINCE));
  }
}
