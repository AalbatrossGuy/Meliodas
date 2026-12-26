function isNewer(version, other) {
  return Services.vc.compare(version, other) > 0;
}

function missingFrom(engine, releases) {
  const newer = releases.filter(({ version }) => isNewer(version, engine));
  const withFixes = newer.filter(({ fixes }) => fixes);
  return {
    newest: newer[0]?.version ?? "",
    count: withFixes.reduce((total, { fixes }) => total + fixes, 0),
    since: withFixes.at(-1)?.date ?? "",
  };
}

export function securityFixes({
  engine,
  releases,
  checkedAt,
  hasFailed,
  isFresh,
  readyUpdate,
}) {
  const missing = missingFrom(engine, releases);
  if (hasFailed) {
    return { state: checkedAt ? "stale" : "unknown", ...missing };
  }
  if (!checkedAt) {
    return { state: "unchecked", ...missing };
  }
  if (!isFresh) {
    return { state: "old", ...missing };
  }
  if (!missing.count) {
    return { state: missing.newest ? "newer" : "newest", ...missing };
  }
  if (!readyUpdate?.engine) {
    return { state: "waiting", ...missing };
  }
  const left = missingFrom(readyUpdate.engine, releases);
  const ready = missing.count - left.count;
  return ready
    ? { state: "ready", ...missing, count: ready, version: readyUpdate.version }
    : { state: "waiting", ...missing };
}
