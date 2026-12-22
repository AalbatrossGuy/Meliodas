const LINE_PATTERNS = [
  /^(?<sha256>[0-9a-f]{64})[ \t]+\*?(?:\.\/)?(?<name>.+)$/i,
  /^SHA256 ?\((?:\.\/)?(?<name>.+)\) ?= ?(?<sha256>[0-9a-f]{64})$/i,
];
const LONE_FINGERPRINT = /^[0-9a-f]{64}$/i;

export function fingerprintsFor(text, fileName) {
  return text
    .split(/\r?\n/)
    .map(line => LINE_PATTERNS.map(pattern => line.trim().match(pattern)))
    .flatMap(matches => matches.find(Boolean)?.groups ?? [])
    .filter(({ name }) => name === fileName || name.endsWith(`/${fileName}`))
    .map(({ sha256 }) => sha256.toLowerCase());
}

export function loneFingerprint(text) {
  const trimmed = text.trim();
  return LONE_FINGERPRINT.test(trimmed) ? [trimmed.toLowerCase()] : [];
}

export function fileNameIn(address) {
  const lastPart = URL.parse(address)?.pathname.split("/").at(-1) ?? "";
  try {
    return decodeURIComponent(lastPart);
  } catch {
    return lastPart;
  }
}
