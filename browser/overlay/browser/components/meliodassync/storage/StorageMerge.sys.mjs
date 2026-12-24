import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";

function isLater(incoming, current) {
  if (incoming.version !== current.version) {
    return incoming.version > current.version;
  }
  if (incoming.changed_at !== current.changed_at) {
    return incoming.changed_at > current.changed_at;
  }
  return incoming.writer > current.writer;
}

function hasSeen(known, { writer, sequence }) {
  return sequence > 0 && (known[writer] ?? 0) >= sequence;
}

function chosen(incoming, current, known) {
  if (!current) {
    return { ...incoming, is_own: 0, is_contested: 0 };
  }
  if (!isLater(incoming, current)) {
    return null;
  }
  const isOverlooked = Boolean(current.is_own) && !hasSeen(known, current);
  const isContested = isOverlooked || Boolean(current.is_contested);
  return { ...incoming, is_own: 0, is_contested: Number(isContested) };
}

function byCollection(records) {
  return Map.groupBy(records, ({ collection }) => collection);
}

export async function mergeRecords(records, known) {
  const tied = [];
  for (const [collection, incoming] of byCollection(records)) {
    const current = await StorageIndex.records(
      collection,
      incoming.map(({ id }) => id)
    );
    const accepted = incoming
      .map(record => chosen(record, current.get(record.id), known))
      .filter(Boolean);
    await StorageIndex.keep(accepted);
    tied.push(
      ...accepted.filter(
        ({ id, version, is_contested: isContested }) =>
          isContested && version === current.get(id).version
      )
    );
  }
  return tied;
}
