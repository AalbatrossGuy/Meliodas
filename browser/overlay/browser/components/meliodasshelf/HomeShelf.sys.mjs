import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const ENABLED_PREF = "meliodas.shelf.enabled";

export const HomeShelf = {
  init() {
    const defaults = Services.prefs.getDefaultBranch("");
    defaults.setBoolPref(ENABLED_PREF, true);
    defaults.setBoolPref("meliodas.photoLocation.enabled", true);
    ShelfFiles.init();
    ShelfStore.init().catch(console.error);
  },
};
