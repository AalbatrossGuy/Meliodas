import { ServerClient } from "moz-src:///browser/components/meliodassync/ServerClient.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  StorageClient: "moz-src:///browser/components/meliodassync/storage/StorageClient.sys.mjs",
});

function client() {
  return SyncSettings.isServerUsed ? ServerClient : lazy.StorageClient;
}

export const SyncClient = {
  fetchChanges: (...request) => client().fetchChanges(...request),
  fetchRecord: (...request) => client().fetchRecord(...request),
  upload: (...request) => client().upload(...request),
  fetchKeyBundles: () => client().fetchKeyBundles(),
  useKeyBundle: bundle => client().useKeyBundle(bundle),
  storeKeyBundle: (...request) => client().storeKeyBundle(...request),
  registerDevice: sealedDetails => client().registerDevice(sealedDetails),
  listDevices: () => client().listDevices(),
  removeDevice: deviceId => client().removeDevice(deviceId),
};
