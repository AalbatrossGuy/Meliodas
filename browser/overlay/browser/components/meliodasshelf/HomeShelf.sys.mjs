import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const ENABLED_PREF = "meliodas.shelf.enabled";

export const HomeShelf = {
  init() {
    Services.prefs.getDefaultBranch("").setBoolPref(ENABLED_PREF, true);
    ShelfFiles.init();
    ShelfStore.init().catch(console.error);
  },
};
