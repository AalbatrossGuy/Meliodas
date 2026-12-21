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

  async pull(since) {
    const { records, cursor } = await SyncClient.fetchChanges(this.name, since);
    const decrypted = [];
    for (const record of records) {
      decrypted.push({
        id: record.id,
        data: await this.cipher.open(record.id, record.payload),
      });
    }
    return { records: decrypted, cursor };
  }

  async push(entries) {
    const sealed = [];
    for (const { id, data } of entries) {
      sealed.push({
        id,
        payload: await this.cipher.seal(id, data),
        deleted: Boolean(data.deleted),
      });
    }
    await SyncClient.upload(this.name, sealed);
  }
}
