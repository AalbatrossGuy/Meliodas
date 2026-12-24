import {
  CollectionCipher,
  fromBase64Url,
  toBase64Url,
} from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { StorageIndex } from "moz-src:///browser/components/meliodassync/storage/StorageIndex.sys.mjs";
import {
  CHANGES,
  FileSealer,
  OBJECTS,
  STORE_FILE,
  digestOf,
  parsedName,
  readWhole,
} from "moz-src:///browser/components/meliodassync/storage/StorageFiles.sys.mjs";

export const FORMAT = 1;
export const ATTEMPTS = "attempt";

export function storeInside(storage, storeId) {
  const inside = path => `${storeId}/${path}`;
  return {
    list: folder => storage.list(inside(folder)),
    read: path => storage.read(inside(path)),
    create: (path, bytes) => storage.create(inside(path), bytes),
    remove: paths => storage.remove(paths.map(inside)),
  };
}

function parsed(bytes) {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export async function checkFormat(storage) {
  const bytes = await storage.read(STORE_FILE);
  if (!bytes) {
    return false;
  }
  const store = parsed(bytes);
  if (!store) {
    return false;
  }
  if (store.format > FORMAT) {
    throw new Error("this synced data needs a newer version of Meliodas");
  }
  return true;
}

export class StorageSession {
  constructor({ storage, storeId, rootKey, sealer, identity }) {
    this.storage = storage;
    this.storeId = storeId;
    this.rootKey = rootKey;
    this.sealer = sealer;
    this.identity = identity;
    this.ciphers = new Map();
  }

  static async open(place, storeId, rootKey) {
    const storage = storeInside(place, storeId);
    if (!(await checkFormat(storage))) {
      throw new Error("the synced files are not there");
    }
    return new StorageSession({
      storage,
      storeId,
      rootKey,
      sealer: await FileSealer.create(rootKey),
      identity: await StorageIndex.identity(storeId),
    });
  }

  get deviceId() {
    return SyncSettings.deviceId;
  }

  async cipher(collection) {
    if (!this.ciphers.has(collection)) {
      this.ciphers.set(
        collection,
        await CollectionCipher.create(this.rootKey, collection)
      );
    }
    return this.ciphers.get(collection);
  }

  async files(folder) {
    const names = await this.storage.list(folder);
    return names.map(parsedName).filter(Boolean);
  }

  async contents(folder, file) {
    const bytes = await readWhole(this.storage, folder, file.name);
    return bytes && this.sealer.open(folder, file, bytes).catch(() => null);
  }

  async write(folder, number, content) {
    const { name, bytes } = await this.sealer.seal(
      folder,
      this.deviceId,
      number,
      content
    );
    if (folder === CHANGES) {
      await StorageIndex.noteFiles(ATTEMPTS, [name]);
    }
    await this.storage.create(`${folder}/${name}`, bytes);
    await StorageIndex.noteFiles(folder, [name]);
    return name;
  }

  async writeObject(payload) {
    const bytes = fromBase64Url(payload);
    const name = `${this.deviceId}.${await digestOf(bytes)}`;
    await this.storage.create(`${OBJECTS}/${name}`, bytes);
    await StorageIndex.noteFiles(OBJECTS, [name]);
    return name;
  }

  async payloadOf({ payload, object }) {
    if (!object) {
      return payload;
    }
    const bytes = await readWhole(this.storage, OBJECTS, object);
    return bytes && toBase64Url(bytes);
  }
}
