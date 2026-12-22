const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
});

const LIFETIME_MS = 30 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;

function pageKey({ partitionKey, privateId }) {
  return `${partitionKey}^${privateId}`;
}

function openPageKeys() {
  return new Set(
    lazy.BrowserWindowTracker.orderedWindows
      .flatMap(win => win.gBrowser?.browsers ?? [])
      .map(browser => browser.browsingContext?.currentWindowGlobal)
      .filter(Boolean)
      .map(({ cookieJarSettings, documentPrincipal }) =>
        pageKey({
          partitionKey: cookieJarSettings?.partitionKey ?? "",
          privateId: documentPrincipal.privateBrowsingId,
        })
      )
  );
}

export const TypedValues = {
  pages: new Map(),
  sweepTimer: null,
  onWatchChange: null,

  set(page, fieldKey, { kind, value, frameSite, isTyped }) {
    if (!page.partitionKey) {
      return;
    }
    const key = pageKey(page);
    const fields = this.pages.get(key) ?? new Map();
    for (const [otherKey, other] of fields) {
      const isStaleCopy =
        other.value === value &&
        other.frameSite === frameSite &&
        otherKey.split(":")[0] !== fieldKey.split(":")[0];
      if (isStaleCopy) {
        fields.delete(otherKey);
      }
    }
    fields.set(fieldKey, {
      kind,
      value,
      frameSite,
      isTyped,
      submitted: false,
      typedAt: Date.now(),
    });
    this.pages.set(key, fields);
    this.watch();
  },

  remove(page, fieldKey) {
    const key = pageKey(page);
    const fields = this.pages.get(key);
    if (fields?.delete(fieldKey) && !fields.size) {
      this.pages.delete(key);
      this.watch();
    }
  },

  markSubmitted(page, fieldKeys) {
    const fields = this.pages.get(pageKey(page));
    const submitted = fieldKeys
      .map(fieldKey => fields?.get(fieldKey)?.value)
      .filter(Boolean);
    for (const entry of fields?.values() ?? []) {
      entry.submitted ||= submitted.includes(entry.value);
    }
  },

  entries(page) {
    return [...(this.pages.get(pageKey(page))?.values() ?? [])];
  },

  watch() {
    const isWatching = this.sweepTimer !== null;
    const shouldWatch = this.pages.size > 0;
    if (isWatching === shouldWatch) {
      return;
    }
    if (shouldWatch) {
      this.sweepTimer = lazy.setInterval(
        () => this.sweep(),
        SWEEP_INTERVAL_MS
      );
    } else {
      lazy.clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.onWatchChange?.(shouldWatch);
  },

  sweep(now = Date.now()) {
    const open = openPageKeys();
    for (const [key, fields] of this.pages) {
      for (const [fieldKey, { typedAt }] of fields) {
        if (now - typedAt > LIFETIME_MS) {
          fields.delete(fieldKey);
        }
      }
      if (!fields.size || !open.has(key)) {
        this.pages.delete(key);
      }
    }
    this.watch();
  },

  clearPrivate() {
    for (const key of this.pages.keys()) {
      if (!key.endsWith("^0")) {
        this.pages.delete(key);
      }
    }
    this.watch();
  },

  clear() {
    this.pages.clear();
    this.watch();
  },
};
