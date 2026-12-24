const DAY_MS = 24 * 60 * 60 * 1000;

export function settledTime(time, now = Date.now()) {
  if (!Number.isFinite(time)) {
    return 0;
  }
  return time > now + DAY_MS ? now : time;
}

export function isRemoteChosen(
  { version, knownVersion },
  { isEdited, localTime = 0, remoteTime }
) {
  if (!version || knownVersion === undefined) {
    return remoteTime > localTime;
  }
  if (version <= knownVersion) {
    return false;
  }
  const isSameStep = version === knownVersion + 1;
  return !isEdited || !isSameStep || remoteTime > localTime;
}
