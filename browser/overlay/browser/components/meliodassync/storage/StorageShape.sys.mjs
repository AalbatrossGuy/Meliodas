import { OBJECT_NAME } from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";

const TEXTS = ["collection", "id", "payload", "object"];
const COUNTS = ["version", "changed_at"];

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isRecord(record) {
  return (
    TEXTS.every(name => typeof record?.[name] === "string") &&
    COUNTS.every(name => isCount(record[name])) &&
    (record.deleted === 0 || record.deleted === 1) &&
    (record.object === "" || OBJECT_NAME.test(record.object))
  );
}

function hasOrigin(record) {
  return typeof record.writer === "string" && isCount(record.sequence);
}

function soundKnown(known) {
  return Object.fromEntries(
    Object.entries(known ?? {}).filter(([, sequence]) => isCount(sequence))
  );
}

export function soundChanges(content, { owner, number }) {
  const records = Array.isArray(content?.records) ? content.records : [];
  return {
    known: soundKnown(content?.known),
    isLast: content?.isLast !== false,
    tidied: isCount(content?.tidied) ? content.tidied : 0,
    records: records
      .filter(isRecord)
      .map(record => ({ ...record, writer: owner, sequence: number })),
  };
}

export function soundSnapshot(content) {
  const records = Array.isArray(content?.records) ? content.records : [];
  return {
    known: soundKnown(content?.known),
    isLast: content?.isLast === true,
    records: records.filter(record => isRecord(record) && hasOrigin(record)),
  };
}
