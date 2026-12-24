import { SYNC_CHOICES } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const KINDS = {
  bookmarks: ["bookmarks"],
  history: ["history"],
  tabs: ["tabs"],
  settings: ["prefs", "site fixes", "search rules", "site trust"],
  pages: ["saved pages"],
  parking: ["parked tabs"],
  accounts: ["accounts"],
  editor: ["editor drafts", "editor library"],
};

export const SyncKinds = {
  ids: Object.keys(KINDS),

  kindOf(engineName) {
    return this.ids.find(kind => KINDS[kind].includes(engineName));
  },

  isOn(kind) {
    return !Services.prefs.getBoolPref(SYNC_CHOICES + kind, false);
  },

  set(kind, isOn) {
    Services.prefs.setBoolPref(SYNC_CHOICES + kind, !isOn);
  },

  isEngineOn({ name }) {
    return this.isOn(this.kindOf(name));
  },
};
