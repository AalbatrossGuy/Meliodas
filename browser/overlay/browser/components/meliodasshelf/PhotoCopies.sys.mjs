const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PAGE_GONE = "window-global-destroyed";
const KEEP_PREF = "meliodas.photoLocation.copyKeepSeconds";
const KEEP_SECONDS = 300;

const copiesByPage = new Map();

function deleteLater(paths) {
  const delay = Services.prefs.getIntPref(KEEP_PREF, KEEP_SECONDS) * 1000;
  lazy.setTimeout(() => {
    for (const path of paths) {
      IOUtils.remove(path, { ignoreAbsent: true }).catch(console.error);
    }
  }, delay);
}

const pageWatcher = {
  observe(page) {
    const paths = copiesByPage.get(page.innerWindowId);
    if (!paths) {
      return;
    }
    copiesByPage.delete(page.innerWindowId);
    deleteLater(paths);
  },
};

let isWatching = false;

export const PhotoCopies = {
  deleteAfterPage(page, paths) {
    if (page.isClosed) {
      deleteLater(paths);
      return;
    }
    if (!isWatching) {
      Services.obs.addObserver(pageWatcher, PAGE_GONE);
      isWatching = true;
    }
    const known = copiesByPage.get(page.innerWindowId) ?? [];
    copiesByPage.set(page.innerWindowId, [...known, ...paths]);
  },
};
