import { RecordBook } from "moz-src:///browser/components/meliodaseditor/RecordBook.sys.mjs";
import { isSensitiveHost } from "moz-src:///browser/components/meliodasparking/SensitiveSites.sys.mjs";

const ACTOR_NAME = "KeptCode";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const LANGUAGES = ["CSS", "JavaScript"];
const SITE = /^[a-z0-9._:[\]-]{1,253}$/;

export const SITE_CODE_CHANGED = "meliodas-site-code:changed";

function isValidRecord(record) {
  return (
    SITE.test(record.site) &&
    LANGUAGES.includes(record.language) &&
    typeof record.code === "string"
  );
}

function keyOf({ site, language }) {
  return `${site} ${language}`;
}

const book = new RecordBook("meliodas-site-code.json", {
  keyOf,
  isValid: isValidRecord,
  onLoad: () => SiteCode.register(),
  onChange: () => {
    SiteCode.register();
    Services.obs.notifyObservers(null, SITE_CODE_CHANGED);
  },
});

export const SiteCode = {
  book,
  isRegistered: false,
  isWatching: false,

  init() {
    if (!this.isWatching) {
      this.isWatching = true;
      Services.obs.addObserver(this, FORGET_SITE_TOPIC);
    }
    return book.init();
  },

  observe(subject, topic, site) {
    this.forgetSite(site).catch(console.error);
  },

  register() {
    if (this.isRegistered) {
      ChromeUtils.unregisterWindowActor(ACTOR_NAME);
      this.isRegistered = false;
    }
    const sites = new Set(
      book
        .list()
        .filter(({ isOn }) => isOn)
        .map(({ site }) => site)
    );
    if (!sites.size) {
      return;
    }
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      parent: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/KeptCodeParent.sys.mjs",
      },
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/KeptCodeChild.sys.mjs",
        events: { DOMDocElementInserted: {} },
      },
      matches: [...sites].map(site =>
        site.startsWith("[") ? `*://${site}/*` : `*://*.${site}/*`
      ),
      safeForUntrustedWebProcess: true,
    });
    this.isRegistered = true;
  },

  list() {
    return book
      .list()
      .sort(
        (first, second) =>
          first.site.localeCompare(second.site) ||
          first.language.localeCompare(second.language)
      );
  },

  find(site, language) {
    return book.find(keyOf({ site, language }));
  },

  keep(site, language, code) {
    return book.put({ site, language, code, isOn: true });
  },

  switch(site, language, isOn) {
    return book.setLocally(keyOf({ site, language }), { isOn });
  },

  remove(site, language) {
    return book.remove(keyOf({ site, language }), { site, language });
  },

  async forgetSite(site) {
    await this.init();
    for (const record of book.list().filter(kept => kept.site === site)) {
      await this.remove(record.site, record.language);
    }
  },

  received(record, known) {
    const isSameCode = known?.code === record.code;
    const isOnAtFirst = record.language === "CSS";
    return {
      ...record,
      isOn: isSameCode ? known.isOn : (isOnAtFirst && (known?.isOn ?? true)),
    };
  },

  toSync({ site, language, code, updatedAt, isRemoved }) {
    return isRemoved
      ? { site, language, updatedAt, deleted: true }
      : { site, language, code, updatedAt };
  },

  codeFor(uri) {
    if (isSensitiveHost(uri.host)) {
      return {};
    }
    const site = Services.eTLD.getSchemelessSite(uri);
    const codeIn = language => {
      const record = this.find(site, language);
      return record?.isOn ? record.code : "";
    };
    return { css: codeIn("CSS"), javascript: codeIn("JavaScript") };
  },
};
