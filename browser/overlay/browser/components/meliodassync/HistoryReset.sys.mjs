import { settledTime } from "moz-src:///browser/components/meliodassync/RecordOrder.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const CLEARED_SETTING = "historyClearedAt";
const REQUESTED_SETTING = "historyClearRequestedAt";

export const RESET_RECORD_ID = "history-reset";

export const HistoryReset = {
  isRemovingVisits: false,

  get clearedAt() {
    return SyncSettings.storedJson(CLEARED_SETTING, 0);
  },

  get requestedAt() {
    return SyncSettings.storedJson(REQUESTED_SETTING, 0);
  },

  request(clearedAt) {
    SyncSettings.storeJson(REQUESTED_SETTING, clearedAt);
  },

  finishRequest(clearedAt) {
    if (clearedAt && this.requestedAt === clearedAt) {
      SyncSettings.storeJson(REQUESTED_SETTING, 0);
    }
  },

  async receive({ fields }, { keepsLocalVisits }) {
    const clearedAt = Math.min(settledTime(fields.clearedAt), Date.now());
    if (clearedAt <= this.clearedAt) {
      return;
    }
    if (!keepsLocalVisits) {
      await this.removeVisitsBefore(clearedAt);
    }
    SyncSettings.storeJson(CLEARED_SETTING, clearedAt);
  },

  async removeVisitsBefore(clearedAt) {
    this.isRemovingVisits = true;
    try {
      await lazy.PlacesUtils.history.removeVisitsByFilter({
        beginDate: new Date(0),
        endDate: new Date(clearedAt),
      });
    } finally {
      this.isRemovingVisits = false;
    }
  },
};
