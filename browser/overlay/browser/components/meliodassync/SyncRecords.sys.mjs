import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { CollectionCipher } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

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
    const { records, cursor } = changes;
    const decrypted = [];
    for (const record of records) {
      decrypted.push({
        id: record.id,
        cursor: record.cursor,
        fields: await this.cipher.open(record.id, record.payload),
      });
    }
    return { records: decrypted, cursor };
  }

  async fetch(recordId) {
    const record = await SyncClient.fetchRecord(this.name, recordId);
    return record ? this.cipher.open(recordId, record.payload) : null;
  }

  async push(entries) {
    const sealed = [];
    for (const { id, fields } of entries) {
      sealed.push({
        id,
        payload: await this.cipher.seal(id, fields),
        deleted: Boolean(fields.deleted),
      });
    }
    if (sealed.length) {
      await SyncClient.upload(this.name, sealed);
    }
  }
}
