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
    .map(({ url, sha256, version }) => ({
      sha256,
      address: namesVersion(url, version) ? url : "",
    }));
}

function summarize(apps) {
  const fingerprints = new Set();
  const addresses = {};
  for (const { sha256, address } of apps
    .filter(({ disabled }) => !disabled)
    .flatMap(filesOf)) {
    fingerprints.add(sha256);
    if (address) {
      (addresses[address] ??= []).push(sha256);
    }
  }
  return { fetchedAt: Date.now(), fingerprints: [...fingerprints], addresses };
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
  if (saved && age >= 0 && age < maxAgeMs) {
    return saved;
  }
  pendingList ??= fetchList().finally(() => (pendingList = null));
  return pendingList;
}

function compare(list, { sha256, addresses }) {
  if (!list) {
    return null;
  }
  if (list.fingerprints.includes(sha256)) {
    return "match";
  }
  return addresses.some(address => Object.hasOwn(list.addresses, address))
    ? "mismatch"
    : null;
}

export async function checkHomebrew(file) {
  if (!FILE_KINDS.test(file.fileName)) {
    return null;
  }
  const result = compare(await loadList(DAY_MS), file);
  return result === "mismatch"
    ? compare(await loadList(HOUR_MS), file)
    : result;
}
