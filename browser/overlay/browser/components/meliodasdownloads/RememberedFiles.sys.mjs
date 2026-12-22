const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const FILE_NAME = "meliodas-remembered-downloads.json";
const MAX_FILES = 3000;
const PRIVATE_ENDED_TOPIC = "last-pb-context-exited";
const HISTORY_PREF = "places.history.enabled";
const VERSION = /\d+\.\d+/;
const MOVING_NAMES =
  /nightly|latest|snapshot|continuous|current|rolling|daily|canary|edge|preview|export|backup|\/(?:api|archive)\//i;

function keyFor(text) {
  const hash = Cc["@mozilla.org/security/hash;1"].createInstance(
    Ci.nsICryptoHash
  );
  hash.init(Ci.nsICryptoHash.SHA256);
  const bytes = new TextEncoder().encode(text);
  hash.update(bytes, bytes.length);
  return hash.finish(true);
}

function isFixedVersion(address) {
  const { pathname, search } = new URL(address);
  return VERSION.test(pathname) && !search && !MOVING_NAMES.test(pathname);
}

function isForgotten({ isPrivate }) {
  return isPrivate || !Services.prefs.getBoolPref(HISTORY_PREF, true);
}

function isObject(value) {
  return value !== null && typeof value === "object";
}

export const RememberedFiles = {
  file: null,
  loading: null,
  privateLabels: new Map(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      dataPostProcessor: ({ fingerprints, downloads }) => ({
        fingerprints: isObject(fingerprints) ? fingerprints : {},
        downloads: isObject(downloads) ? downloads : {},
      }),
    });
    Services.obs.addObserver(
      () => this.privateLabels.clear(),
      PRIVATE_ENDED_TOPIC
    );
    PlacesObservers.addListener(["history-cleared", "page-removed"], events =>
      events.forEach(event => this.forget(event))
    );
    await this.file.load();
  },

  forget({ type, url }) {
    const saved = this.file.data;
    if (type === "history-cleared") {
      saved.fingerprints = {};
      saved.downloads = {};
    } else {
      const key = keyFor(url);
      delete saved.fingerprints?.[saved.downloads?.[key]?.link];
      delete saved.downloads?.[key];
    }
    this.file.saveSoon();
  },

  check({ link, sha256, isPrivate, isSubmitted }) {
    const known = isForgotten({ isPrivate }) || isSubmitted
      ? null
      : this.file.data.fingerprints[keyFor(link)];
    return known && known !== sha256 && isFixedVersion(link)
      ? "mismatch"
      : null;
  },

  setLabel({ link, address, path, isPrivate }, label, source) {
    if (isForgotten({ isPrivate })) {
      this.privateLabels.set(keyFor(`${address} ${path}`), { label, source });
      return;
    }
    const { downloads } = this.file.data;
    const download = (downloads[keyFor(address)] ??= {
      link: keyFor(link),
      labels: {},
    });
    download.labels[keyFor(path)] = label;
    download.sources = { ...download.sources, [keyFor(path)]: source };
    this.dropOldest();
    this.file.saveSoon();
  },

  accept({ link, sha256, isPrivate }) {
    if (!isForgotten({ isPrivate })) {
      this.file.data.fingerprints[keyFor(link)] = sha256;
      this.file.saveSoon();
    }
  },

  dropOldest() {
    for (const saved of Object.values(this.file.data)) {
      const keys = Object.keys(saved);
      const extraCount = Math.max(0, keys.length - MAX_FILES);
      keys.slice(0, extraCount).forEach(key => delete saved[key]);
    }
  },

  noted(address, path) {
    return this.privateLabels.get(keyFor(`${address} ${path}`));
  },

  labelFor(address, path, isPrivate) {
    if (isForgotten({ isPrivate })) {
      return this.noted(address, path)?.label;
    }
    const download = this.file?.data?.downloads[keyFor(address)];
    return download?.labels[keyFor(path)];
  },

  sourceFor(address, path, isPrivate) {
    if (isForgotten({ isPrivate })) {
      return this.noted(address, path)?.source ?? null;
    }
    const download = this.file?.data?.downloads[keyFor(address)];
    return download?.sources?.[keyFor(path)] ?? null;
  },
};
