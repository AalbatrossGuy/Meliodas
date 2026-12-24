import { RecordVersions } from "moz-src:///browser/components/meliodassync/RecordVersions.sys.mjs";
import { SyncActivity } from "moz-src:///browser/components/meliodassync/SyncActivity.sys.mjs";
import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { CollectionCipher } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { UnreadableRecords } from "moz-src:///browser/components/meliodassync/UnreadableRecords.sys.mjs";

async function opened(
  cipher,
  { id, cursor, payload, stored_at: storedAt, is_contested: isContested = false }
) {
  const content = await cipher.open(id, payload).catch(() => null);
  if (content === null || typeof content !== "object") {
    return null;
  }
  const { version = 0, ...fields } = content;
  const isVersion = Number.isSafeInteger(version) && version >= 0;
  return isVersion
    ? { id, cursor, storedAt, version, fields, isContested }
    : null;
}

function versionNote({ id, version, fields }) {
  return { id, version, isDeleted: Boolean(fields.deleted) };
}

export class SyncedCollection {
  constructor(name, cipher) {
    this.name = name;
    this.cipher = cipher;
    this.seenCursor = null;
    this.pulled = new Map();
    this.sealedVersions = new Map();
  }

  static async open(rootKey, name) {
    return new SyncedCollection(name, await CollectionCipher.create(rootKey, name));
  }

  async readable(records) {
    const readable = [];
    const unreadableIds = [];
    for (const record of records) {
      const content = await opened(this.cipher, record);
      if (content) {
        readable.push(content);
      } else {
        unreadableIds.push(record.id);
      }
    }
    await UnreadableRecords.note(
      this.name,
      readable.map(({ id }) => id),
      unreadableIds
    );
    return { readable, unreadable: unreadableIds.length };
  }

  async withoutOutdated(records) {
    const known = await RecordVersions.known(
      this.name,
      records.map(({ id }) => id)
    );
    const isOutdated = ({ id, version }) => version < (known.get(id) ?? 0);
    RecordVersions.noteOutdated(
      this.name,
      records.filter(isOutdated).map(({ id }) => id)
    );
    return records
      .filter(record => !isOutdated(record))
      .map(record => ({ ...record, knownVersion: known.get(record.id) }));
  }

  async pull(since, { owns = () => true, excludeOwn = false, pageSize } = {}) {
    const changes = await SyncClient.fetchChanges(this.name, since, {
      excludeOwn,
      pageSize,
    });
    if (!changes) {
      return null;
    }
    const offered = changes.records.filter(({ id }) => owns(id));
    const { readable, unreadable } = await this.readable(offered);
    const records = await this.withoutOutdated(readable);
    SyncActivity.noteReceived(
      this.name,
      records.filter(({ version, knownVersion }) => version !== knownVersion)
        .length
    );
    this.seenCursor = changes.cursor;
    this.pulled = new Map(records.map(record => [record.id, record]));
    return {
      records,
      cursor: changes.cursor,
      serverTime: changes.time,
      idsOnServer: offered.map(({ id }) => id),
      unreadable,
    };
  }

  async keepVersions() {
    await RecordVersions.note(
      this.name,
      [...this.pulled.values()].map(versionNote)
    );
  }

  async keepCursor(cursorName) {
    await this.keepVersions();
    SyncSettings.setCursor(cursorName, this.seenCursor);
  }

  async liveIds() {
    const ids = new Set(await RecordVersions.liveIds(this.name));
    for (const { id, fields } of this.pulled.values()) {
      if (fields.deleted) {
        ids.delete(id);
      } else {
        ids.add(id);
      }
    }
    return [...ids];
  }

  isUnreadable(recordId) {
    return UnreadableRecords.has(this.name, recordId);
  }

  async fetch(recordId) {
    const record = await SyncClient.fetchRecord(this.name, recordId);
    if (!record) {
      return null;
    }
    const content = await opened(this.cipher, record);
    if (!content) {
      throw new Error("unreadable-record");
    }
    const [current] = await this.withoutOutdated([content]);
    if (!current) {
      throw new Error("outdated-record");
    }
    await RecordVersions.note(this.name, [versionNote(current)]);
    return current.fields;
  }

  async sealed(entries) {
    const known = await RecordVersions.known(
      this.name,
      entries.map(({ id }) => id)
    );
    const sealed = [];
    for (const { id, fields } of entries) {
      const seen = Math.max(
        known.get(id) ?? 0,
        this.pulled.get(id)?.version ?? 0
      );
      const version = seen + 1;
      this.sealedVersions.set(id, versionNote({ id, version, fields }));
      sealed.push({
        id,
        payload: await this.cipher.seal(id, { ...fields, version }),
        deleted: Boolean(fields.deleted),
      });
    }
    return sealed;
  }

  async push(entries) {
    return this.send(await this.sealed(entries));
  }

  async send(sealed) {
    await UnreadableRecords.init();
    const allowed = sealed.filter(({ id }) => !this.isUnreadable(id));
    if (!allowed.length) {
      return null;
    }
    const { time } = await SyncClient.upload(this.name, allowed, {
      seenCursor: this.seenCursor,
    });
    SyncActivity.noteSent(this.name, allowed);
    await RecordVersions.note(
      this.name,
      allowed.map(({ id }) => this.sealedVersions.get(id))
    );
    return time;
  }
}
