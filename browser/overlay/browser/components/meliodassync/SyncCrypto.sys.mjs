const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
const RECOVERY_GROUP_SIZE = 4;
const IV_LENGTH = 12;
const WRAP_INFO = "meliodas-wrap-v1";
const COLLECTION_INFO = "meliodas-collection-v1:";

export function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64Url(bytes) {
  return ChromeUtils.base64URLEncode(bytes, { pad: false });
}

export function fromBase64Url(text) {
  return new Uint8Array(
    ChromeUtils.base64URLDecode(text, { padding: "reject" })
  );
}

function joinBytes(first, second) {
  const joined = new Uint8Array(first.length + second.length);
  joined.set(first);
  joined.set(second, first.length);
  return joined;
}

export function encodeRecoveryKey(bytes) {
  let bitBuffer = 0;
  let bitCount = 0;
  let characters = "";
  for (const byte of bytes) {
    bitBuffer = (bitBuffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      characters += RECOVERY_ALPHABET[(bitBuffer >> bitCount) & 31];
    }
  }
  if (bitCount > 0) {
    characters += RECOVERY_ALPHABET[(bitBuffer << (5 - bitCount)) & 31];
  }
  const groups = characters.match(new RegExp(`.{1,${RECOVERY_GROUP_SIZE}}`, "g"));
  return groups.join("-");
}

export function decodeRecoveryKey(text, byteLength) {
  const characters = text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  const bytes = [];
  let bitBuffer = 0;
  let bitCount = 0;
  for (const character of characters) {
    const value = RECOVERY_ALPHABET.indexOf(character);
    if (value < 0) {
      throw new Error("invalid-recovery-key");
    }
    bitBuffer = ((bitBuffer << 5) | value) & 0xffff;
    bitCount += 5;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes.push((bitBuffer >> bitCount) & 255);
    }
  }
  if (bytes.length !== byteLength) {
    throw new Error("invalid-recovery-key");
  }
  return new Uint8Array(bytes);
}

async function deriveAesKey(secret, salt, info, usages) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    secret,
    "HKDF",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: textEncoder.encode(info) },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

async function sealBytes(key, plaintext, additionalData) {
  const iv = randomBytes(IV_LENGTH);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData },
    key,
    plaintext
  );
  return joinBytes(iv, new Uint8Array(ciphertext));
}

async function openBytes(key, sealed, additionalData) {
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.slice(0, IV_LENGTH), additionalData },
    key,
    sealed.slice(IV_LENGTH)
  );
  return new Uint8Array(plaintext);
}

export async function wrapRootKey(rootKey, recoveryKey) {
  const salt = randomBytes(16);
  const wrappingKey = await deriveAesKey(recoveryKey, salt, WRAP_INFO, [
    "encrypt",
  ]);
  const wrapped = await sealBytes(
    wrappingKey,
    rootKey,
    textEncoder.encode(WRAP_INFO)
  );
  return {
    wrapped_key: toBase64Url(wrapped),
    key_salt: toBase64Url(salt),
    format_version: 1,
  };
}

export async function unwrapRootKey(bundle, recoveryKey) {
  const wrappingKey = await deriveAesKey(
    recoveryKey,
    fromBase64Url(bundle.key_salt),
    WRAP_INFO,
    ["decrypt"]
  );
  return openBytes(
    wrappingKey,
    fromBase64Url(bundle.wrapped_key),
    textEncoder.encode(WRAP_INFO)
  );
}

export class CollectionCipher {
  constructor(collection, key) {
    this.collection = collection;
    this.key = key;
  }

  static async create(rootKey, collection) {
    const key = await deriveAesKey(
      rootKey,
      new Uint8Array(0),
      COLLECTION_INFO + collection,
      ["encrypt", "decrypt"]
    );
    return new CollectionCipher(collection, key);
  }

  recordLabel(recordId) {
    return textEncoder.encode(`${this.collection}/${recordId}`);
  }

  async seal(recordId, data) {
    const plaintext = textEncoder.encode(JSON.stringify(data));
    const sealed = await sealBytes(this.key, plaintext, this.recordLabel(recordId));
    return toBase64Url(sealed);
  }

  async open(recordId, payload) {
    const plaintext = await openBytes(
      this.key,
      fromBase64Url(payload),
      this.recordLabel(recordId)
    );
    return JSON.parse(textDecoder.decode(plaintext));
  }
}
