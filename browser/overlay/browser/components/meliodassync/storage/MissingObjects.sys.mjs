import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";

const SETTING = "missingObjects";

async function saved() {
  return JSON.parse((await StorageIndex.setting(SETTING)) || "[]");
}

async function save(missing) {
  const text = JSON.stringify(missing);
  if (text !== ((await StorageIndex.setting(SETTING)) || "[]")) {
    await StorageIndex.setSetting(SETTING, text);
  }
}

export const MissingObjects = {
  async note(collection, ids) {
    const known = await saved();
    const isKnown = id =>
      known.some(item => item.collection === collection && item.id === id);
    const added = ids
      .filter(id => !isKnown(id))
      .map(id => ({ collection, id, since: Date.now() }));
    await save([...known, ...added]);
  },

  async serveArrived(session) {
    const stillMissing = [];
    for (const item of await saved()) {
      const records = await StorageIndex.records(item.collection, [item.id]);
      const record = records.get(item.id);
      const isArrived = !record || (await session.payloadOf(record));
      if (!isArrived) {
        stillMissing.push(item);
      } else if (record) {
        await StorageIndex.keep([record]);
      }
    }
    await save(stillMissing);
  },

  async oldestSince() {
    const [oldest] = await saved();
    return oldest?.since ?? 0;
  },
};
