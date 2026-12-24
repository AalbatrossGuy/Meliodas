import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { CollectionCipher } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const COLLECTION = "devices";
const MAX_NAME_LENGTH = 200;
const UNREADABLE_NAME = "Unknown device";

async function openedDevice(cipher, { id, name, platform, last_seen }) {
  const device = { id, name, platform, lastSeen: last_seen };
  if (platform) {
    return device;
  }
  const details = await cipher.open(id, name).catch(() => null);
  return {
    ...device,
    name: details?.name ?? UNREADABLE_NAME,
    platform: details?.platform ?? "",
  };
}

export const SyncDevices = {
  async register(rootKey) {
    const cipher = await CollectionCipher.create(rootKey, COLLECTION);
    const details = {
      name: SyncSettings.deviceName.slice(0, MAX_NAME_LENGTH),
      platform: Services.appinfo.OS,
    };
    await SyncClient.registerDevice(
      await cipher.seal(SyncSettings.deviceId, details)
    );
  },

  async list(rootKey) {
    const cipher = await CollectionCipher.create(rootKey, COLLECTION);
    const devices = await SyncClient.listDevices();
    return Promise.all(devices.map(device => openedDevice(cipher, device)));
  },
};
