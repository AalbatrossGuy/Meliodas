import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";
import {
  HOMEBREW_KEY,
  HOMEBREW_KEY_ID,
} from "moz-src:///browser/components/meliodasdownloads/TrustedKeys.sys.mjs";

const LIST_ADDRESS = "https://formulae.brew.sh/api/cask.jws.json";
const FILE_NAME = "meliodas-homebrew-list.json";
const FILE_KINDS = /\.(?:dmg|pkg|zip)$/i;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TIMEOUT_MS = 60 * 1000;
const MAX_LIST_BYTES = 80 * 1024 * 1024;
const SALT_BYTES = 64;
const BASE64URL = { alphabet: "base64url" };
const SIGNATURE_METHOD = { name: "RSA-PSS", hash: "SHA-512" };

let pendingList = null;

function listPath() {
  return PathUtils.join(PathUtils.profileDir, FILE_NAME);
}

async function isSignedByHomebrew({ payload, signatures }) {
  const signature = signatures.find(
    ({ header }) => header.kid === HOMEBREW_KEY_ID
  );
  const publicKey = await crypto.subtle.importKey(
    "spki",
    Uint8Array.fromBase64(HOMEBREW_KEY),
    SIGNATURE_METHOD,
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    { name: "RSA-PSS", saltLength: SALT_BYTES },
    publicKey,
    Uint8Array.fromBase64(signature.signature, BASE64URL),
    new TextEncoder().encode(`${signature.protected}.${payload}`)
  );
}

function namesVersion(address, version) {
  return version
    .split(/[,+-]/)
    .filter(part => part.length > 1)
    .some(part =>
      [part, part.replaceAll(".", "_"), part.replaceAll(".", "")].some(
        spelling => address.includes(spelling)
      )
    );
}

function filesOf(app) {
  const { variations = {}, ...main } = app;
  return [main, ...Object.values(variations).map(own => ({ ...main, ...own }))]
    .filter(({ sha256 }) => /^[0-9a-f]{64}$/.test(sha256))
    .filter(({ url }) => typeof url === "string")
    .map(({ url, sha256, version, token }) => ({
      sha256,
      address: url,
      cask: String(token ?? ""),
      isFixed: namesVersion(url, String(version ?? "")),
    }));
}

function summarize(apps) {
  const files = new Map();
  for (const { sha256, address, cask, isFixed } of apps
    .filter(({ disabled }) => !disabled)
    .flatMap(filesOf)) {
    const file = files.get(address) ?? { cask, isFixed, fingerprints: [] };
    file.fingerprints.push(sha256);
    files.set(address, file);
  }
  return { fetchedAt: Date.now(), files: Object.fromEntries(files) };
}

async function fetchList() {
  const record = await requestRecord(LIST_ADDRESS, {
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_LIST_BYTES,
  });
  if (!record?.isFound) {
    return null;
  }
  const envelope = JSON.parse(textOf(record));
  if (!(await isSignedByHomebrew(envelope))) {
    throw new Error("Homebrew list signature is wrong");
  }
  const list = summarize(JSON.parse(envelope.payload));
  await IOUtils.writeJSON(listPath(), list, { tmpPath: `${listPath()}.tmp` });
  return list;
}

async function savedList() {
  try {
    return await IOUtils.readJSON(listPath());
  } catch {
    return null;
  }
}

async function loadList(maxAgeMs) {
  const saved = await savedList();
  const age = Date.now() - (saved?.fetchedAt ?? 0);
  if (saved?.files && age >= 0 && age < maxAgeMs) {
    return saved;
  }
  pendingList ??= fetchList().finally(() => (pendingList = null));
  return pendingList;
}

function compare(list, { sha256, addresses }) {
  const known = addresses
    .filter(address => Object.hasOwn(list?.files ?? {}, address))
    .map(address => list.files[address]);
  const matching = known.find(({ fingerprints }) =>
    fingerprints.includes(sha256)
  );
  if (matching) {
    const source = { kind: "homebrew", name: matching.cask };
    return { result: "match", source };
  }
  return known.some(({ isFixed }) => isFixed) ? { result: "mismatch" } : null;
}

export async function checkHomebrew(file) {
  if (!FILE_KINDS.test(file.fileName)) {
    return null;
  }
  const found = compare(await loadList(DAY_MS), file);
  return found?.result === "mismatch"
    ? compare(await loadList(HOUR_MS), file)
    : found;
}
