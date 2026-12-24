import { CollectionCipher } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

export const CHANGES = "log";
export const SNAPSHOTS = "snap";
export const OBJECTS = "obj";
export const KEYS = "keys";
export const STORE_FILE = "store.json";
export const STORE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const NUMBERED_NAME = /^([\w-]{1,64})\.(\d{10})\.([0-9a-f]{32})$/;
export const OBJECT_NAME = /^([\w-]{1,64})\.([0-9a-f]{32})$/;

const CIPHER_NAME = "storage-files";
const DIGEST_BYTES = 16;

export async function digestOf(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest).slice(0, DIGEST_BYTES).toHex();
}

export function numberedName(owner, number, digest) {
  return `${owner}.${String(number).padStart(10, "0")}.${digest}`;
}

export function parsedName(name) {
  const [, owner, number, digest] = NUMBERED_NAME.exec(name) ?? [];
  return owner ? { name, owner, number: Number(number), digest } : null;
}

export async function readWhole(storage, folder, name) {
  const bytes = await storage.read(`${folder}/${name}`);
  const isWhole = bytes && name.endsWith(await digestOf(bytes));
  return isWhole ? bytes : null;
}

export class FileSealer {
  constructor(cipher) {
    this.cipher = cipher;
  }

  static async create(rootKey) {
    return new FileSealer(await CollectionCipher.create(rootKey, CIPHER_NAME));
  }

  async seal(folder, owner, number, content) {
    const bytes = await this.cipher.sealToBytes(
      `${folder}/${owner}/${number}`,
      content
    );
    return { name: numberedName(owner, number, await digestOf(bytes)), bytes };
  }

  open(folder, { owner, number }, bytes) {
    return this.cipher.openFromBytes(`${folder}/${owner}/${number}`, bytes);
  }
}
