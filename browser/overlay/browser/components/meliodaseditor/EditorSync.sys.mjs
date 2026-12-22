import { SyncScheduler } from "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const SYNC_DELAY_MS = 15 * 1000;

export const EditorSync = {
  request() {
    if (SyncSettings.isConfigured) {
      SyncScheduler.syncSoon(SYNC_DELAY_MS);
    }
  },
};
