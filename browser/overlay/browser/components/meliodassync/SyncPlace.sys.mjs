import { SecretStore } from "moz-src:///browser/components/meliodassync/SecretStore.sys.mjs";
import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const STORAGE_ROOT = "moz-src:///browser/components/meliodassync/storage/";
const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FolderStorage: `${STORAGE_ROOT}FolderStorage.sys.mjs`,
  GitHubStorage: `${STORAGE_ROOT}GitHubStorage.sys.mjs`,
  GoogleDriveStorage: `${STORAGE_ROOT}GoogleDriveStorage.sys.mjs`,
  GoogleSignIn: `${STORAGE_ROOT}GoogleSignIn.sys.mjs`,
  PushSocket: "moz-src:///browser/components/meliodassync/PushSocket.sys.mjs",
  StorageClient: `${STORAGE_ROOT}StorageClient.sys.mjs`,
  WebDavStorage: `${STORAGE_ROOT}WebDavStorage.sys.mjs`,
});

const STORAGES = {
  folder: details => new lazy.FolderStorage(details),
  webdav: details => new lazy.WebDavStorage(details),
  google: details => new lazy.GoogleDriveStorage(details),
  github: details => new lazy.GitHubStorage(details),
};

class NoSignal {
  isHealthy = false;
  stopped = true;

  start() {
    this.stopped = false;
  }

  stop() {
    this.stopped = true;
  }

  renew() {}
}

export const SyncPlace = {
  available() {
    const kinds = Object.keys(STORAGES).filter(
      kind => kind !== "google" || lazy.GoogleSignIn.isAvailable
    );
    return ["server", ...kinds];
  },

  signInToGoogle(win) {
    return lazy.GoogleSignIn.signIn(win);
  },

  isConnected() {
    return SyncSettings.isServerUsed
      ? SyncAuth.isSignedIn()
      : Promise.resolve(true);
  },

  createSignal(listeners) {
    return SyncSettings.isServerUsed
      ? new lazy.PushSocket(listeners)
      : new NoSignal();
  },

  async storage() {
    const { kind, ...details } = SyncSettings.place;
    const { placeSecret } = await SecretStore.read();
    return STORAGES[kind]({ ...details, secret: placeSecret ?? "" });
  },

  async choose({ kind, ...details }, secret = "") {
    await STORAGES[kind]({ ...details, secret }).connect();
    await SecretStore.update({
      rootKey: undefined,
      placeSecret: secret || undefined,
    });
    SyncSettings.place = { kind, ...details };
    lazy.StorageClient.close();
  },

  async renewSecret(secret) {
    const { kind, ...details } = SyncSettings.place;
    await STORAGES[kind]({ ...details, secret }).connect();
    await SecretStore.update({ placeSecret: secret });
    lazy.StorageClient.close();
  },

  async leave() {
    if (SyncSettings.isServerUsed) {
      await SyncAuth.signOut();
      return;
    }
    await lazy.StorageClient.leave();
    await SecretStore.clear();
  },

  async beginRound() {
    if (!SyncSettings.isServerUsed) {
      await lazy.StorageClient.beginRound();
    }
  },

  async finishRound() {
    if (!SyncSettings.isServerUsed) {
      await lazy.StorageClient.finishRound();
    }
  },

  notices() {
    return SyncSettings.isServerUsed ? [] : lazy.StorageClient.notices;
  },
};
