import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { CollectionCipher } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";
import { UnreadableRecords } from "moz-src:///browser/components/meliodassync/UnreadableRecords.sys.mjs";

async function opened(cipher, { id, cursor, payload }) {
  const fields = await cipher.open(id, payload).catch(() => null);
  const isRecord = fields !== null && typeof fields === "object";
  return isRecord ? { id, cursor, fields } : null;
}

export class SyncedCollection {
  constructor(name, cipher) {
    this.name = name;
    this.cipher = cipher;
  }

  static async open(rootKey, name) {
    return new SyncedCollection(name, await CollectionCipher.create(rootKey, name));
  }

  async pull(since, options = {}) {
    const changes = await SyncClient.fetchChanges(this.name, since, options);
    if (!changes) {
      return null;
    }
    const records = [];
    const unreadableIds = [];
    for (const record of changes.records) {
      const readable = await opened(this.cipher, record);
      if (readable) {
        records.push(readable);
      } else {
        unreadableIds.push(record.id);
      }
    }
    await UnreadableRecords.note(
      this.name,
      records.map(({ id }) => id),
      unreadableIds
    );
    return { records, cursor: changes.cursor, unreadable: unreadableIds.length };
  }

  isUnreadable(recordId) {
    return UnreadableRecords.has(this.name, recordId);
  }

  async fetch(recordId) {
    const record = await SyncClient.fetchRecord(this.name, recordId);
    return record ? this.cipher.open(recordId, record.payload) : null;
  }

  async sealed({ id, fields }) {
    return {
      id,
      payload: await this.cipher.seal(id, fields),
      deleted: Boolean(fields.deleted),
    };
  }

  async push(entries) {
    const sealed = [];
    for (const entry of entries) {
      sealed.push(await this.sealed(entry));
    }
    await this.send(sealed);
  }

  async send(sealed) {
    await UnreadableRecords.init();
    const allowed = sealed.filter(({ id }) => !this.isUnreadable(id));
    if (allowed.length) {
      await SyncClient.upload(this.name, allowed);
    }
  }
}
