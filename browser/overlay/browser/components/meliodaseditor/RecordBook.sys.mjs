import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

export class RecordBook {
  constructor(fileName, { keyOf, isValid, onLoad, onChange }) {
    this.file = new EncryptedFile(fileName);
    this.keyOf = keyOf;
    this.isValid = isValid;
    this.onLoad = onLoad;
    this.onChange = onChange;
    this.records = new Map();
    this.loading = null;
    this.pendingWrite = Promise.resolve();
  }

  init() {
    return (this.loading ??= this.load());
  }

  async load() {
    const { records = "[]" } = await this.file.read();
    for (const record of JSON.parse(records)) {
      this.records.set(this.keyOf(record), record);
    }
    this.onLoad();
  }

  save() {
    const write = () =>
      this.file.write({ records: JSON.stringify([...this.records.values()]) });
    this.pendingWrite = this.pendingWrite.then(write, write);
    this.onChange();
    return this.pendingWrite;
  }

  list() {
    return [...this.records.values()].filter(({ isRemoved }) => !isRemoved);
  }

  find(key) {
    const record = this.records.get(key);
    return record?.isRemoved ? undefined : record;
  }

  put(record) {
    this.records.set(this.keyOf(record), {
      ...record,
      updatedAt: Date.now(),
      isUnsynced: true,
    });
    return this.save();
  }

  setLocally(key, changes) {
    Object.assign(this.records.get(key), changes);
    return this.save();
  }

  remove(key, identity) {
    this.records.set(key, {
      ...identity,
      updatedAt: Date.now(),
      isRemoved: true,
      isUnsynced: true,
    });
    return this.save();
  }

  unsynced() {
    return [...this.records.values()].filter(({ isUnsynced }) => isUnsynced);
  }

  markAllUnsynced() {
    for (const record of this.records.values()) {
      record.isUnsynced = true;
    }
  }

  markSynced(sent) {
    for (const record of sent) {
      const key = this.keyOf(record);
      if (this.records.get(key) !== record) {
        continue;
      }
      if (record.isRemoved) {
        this.records.delete(key);
      } else {
        record.isUnsynced = false;
      }
    }
    return this.save();
  }

  applyRemote(incoming, merge = record => record) {
    for (const { deleted, ...record } of incoming) {
      const key = this.keyOf(record);
      const known = this.records.get(key);
      if (known && known.updatedAt >= record.updatedAt) {
        continue;
      }
      if (deleted) {
        this.records.delete(key);
      } else if (this.isValid(record)) {
        this.records.set(key, {
          ...merge(record, known),
          isUnsynced: false,
        });
      }
    }
    return this.save();
  }
}
