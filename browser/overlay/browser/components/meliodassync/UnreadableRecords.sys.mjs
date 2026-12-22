const FOLDER_NAME = "meliodas-sync";
const FILE_NAME = "unreadable-records.json";
const MAX_IDS_PER_COLLECTION = 1000;

function filePath() {
  return PathUtils.join(PathUtils.profileDir, FOLDER_NAME, FILE_NAME);
}

export const UnreadableRecords = {
  idsByCollection: new Map(),
  loading: null,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const saved = await IOUtils.readJSON(filePath()).catch(() => ({}));
    for (const [collection, ids] of Object.entries(saved)) {
      this.idsByCollection.set(collection, new Set(ids));
    }
  },

  save() {
    const saved = Object.fromEntries(
      [...this.idsByCollection].map(([collection, ids]) => [collection, [...ids]])
    );
    const write = async () => {
      await IOUtils.makeDirectory(PathUtils.parent(filePath()));
      await IOUtils.writeJSON(filePath(), saved, {
        tmpPath: `${filePath()}.tmp`,
      });
    };
    this.pendingWrite = this.pendingWrite.then(write, write);
    return this.pendingWrite;
  },

  has(collection, recordId) {
    return this.idsByCollection.get(collection)?.has(recordId) ?? false;
  },

  count() {
    return [...this.idsByCollection.values()].reduce(
      (total, ids) => total + ids.size,
      0
    );
  },

  async note(collection, readableIds, unreadableIds) {
    await this.init();
    const known = this.idsByCollection.get(collection) ?? new Set();
    const sizeBefore = known.size;
    const nowReadable = readableIds.filter(id => known.delete(id));
    const room = MAX_IDS_PER_COLLECTION - known.size;
    for (const id of unreadableIds.slice(0, Math.max(0, room))) {
      known.add(id);
    }
    this.idsByCollection.set(collection, known);
    const isUnchanged = !nowReadable.length && known.size === sizeBefore;
    if (!isUnchanged) {
      await this.save();
    }
  },

  async clear() {
    await this.init();
    this.idsByCollection.clear();
    const remove = () => IOUtils.remove(filePath(), { ignoreAbsent: true });
    this.pendingWrite = this.pendingWrite.then(remove, remove);
    await this.pendingWrite;
  },
};
