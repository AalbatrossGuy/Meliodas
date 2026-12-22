import { CollectionCipher, decodeRecoveryKey, unwrapRootKey } from "./SyncCrypto.mjs";

const DATABASE_NAME = "meliodas-web";
const STORE_NAME = "collection-keys";
const RECOVERY_KEY_BYTES = 32;

function completed(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function keyStore(mode) {
  const opening = indexedDB.open(DATABASE_NAME, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE_NAME);
  const database = await completed(opening);
  return database.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
}

function keyName(subject, collection) {
  return `${subject}/${collection}`;
}

export async function rememberedCiphers(subject, collections) {
  const store = await keyStore("readonly");
  const keys = await Promise.all(
    collections.map(collection =>
      completed(store.get(keyName(subject, collection)))
    )
  );
  if (keys.some(key => !key)) {
    return null;
  }
  return keys.map((key, index) => new CollectionCipher(collections[index], key));
}

export async function unlock(bundle, recoveryKeyText, collections) {
  const recoveryKey = decodeRecoveryKey(recoveryKeyText, RECOVERY_KEY_BYTES);
  const rootKey = await unwrapRootKey(bundle, recoveryKey);
  return Promise.all(
    collections.map(collection => CollectionCipher.create(rootKey, collection))
  );
}

export async function remember(subject, ciphers) {
  const store = await keyStore("readwrite");
  await Promise.all(
    ciphers.map(cipher =>
      completed(store.put(cipher.key, keyName(subject, cipher.collection)))
    )
  );
}

export async function forget() {
  const store = await keyStore("readwrite");
  await completed(store.clear());
}
