import { SecretStore } from "moz-src:///browser/components/meliodassync/SecretStore.sys.mjs";
import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import {
  decodeRecoveryKey,
  encodeRecoveryKey,
  fromBase64Url,
  randomBytes,
  toBase64Url,
  unwrapRootKey,
  wrapRootKey,
} from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

const KEY_LENGTH = 32;

export const SyncKeys = {
  async rootKey() {
    const { rootKey } = await SecretStore.read();
    if (!rootKey) {
      throw new Error("missing-root-key");
    }
    return fromBase64Url(rootKey);
  },

  async hasLocalRootKey() {
    const { rootKey } = await SecretStore.read();
    return Boolean(rootKey);
  },

  async hasRemoteKeyBundle() {
    return Boolean(await SyncClient.fetchKeyBundle());
  },

  async createRootKey() {
    const rootKey = randomBytes(KEY_LENGTH);
    await SecretStore.update({ rootKey: toBase64Url(rootKey) });
    try {
      return await this.publishRecoveryKey(rootKey, false);
    } catch (error) {
      await SecretStore.update({ rootKey: undefined });
      throw error;
    }
  },

  async rotateRecoveryKey() {
    return this.publishRecoveryKey(await this.rootKey(), true);
  },

  async publishRecoveryKey(rootKey, replace) {
    const recoveryKey = randomBytes(KEY_LENGTH);
    const bundle = await wrapRootKey(rootKey, recoveryKey);
    await SyncClient.storeKeyBundle(bundle, replace);
    return encodeRecoveryKey(recoveryKey);
  },

  async restoreRootKey(recoveryText) {
    const bundle = await SyncClient.fetchKeyBundle();
    if (!bundle) {
      throw new Error("missing-key-bundle");
    }
    const recoveryKey = decodeRecoveryKey(recoveryText, KEY_LENGTH);
    const rootKey = await unwrapRootKey(bundle, recoveryKey).catch(() => {
      throw new Error("wrong-recovery-key");
    });
    await SecretStore.update({ rootKey: toBase64Url(rootKey) });
  },
};
