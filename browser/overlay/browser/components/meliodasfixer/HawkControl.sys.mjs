import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ExtensionParent: "resource://gre/modules/ExtensionParent.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const EXTENSION_ID = "uBlock0@raymondhill.net";
const ACTOR_NAME = "HawkControl";
const READY_ATTEMPTS = 40;
const READY_INTERVAL_MS = 500;
const UNAVAILABLE = { ready: false, supported: false, canTrust: false };

let actorRegistered = false;

function registerActor() {
  if (actorRegistered) {
    return;
  }
  actorRegistered = true;
  ChromeUtils.registerWindowActor(ACTOR_NAME, {
    parent: {
      esModuleURI:
        "moz-src:///browser/components/meliodasfixer/HawkControlParent.sys.mjs",
    },
    child: {
      esModuleURI:
        "moz-src:///browser/components/meliodasfixer/HawkControlChild.sys.mjs",
    },
    matches: ["moz-extension://*/*"],
    remoteTypes: ["extension"],
  });
}

function backgroundActor() {
  registerActor();
  const extension = WebExtensionPolicy.getByID(EXTENSION_ID)?.extension;
  const background = [...(extension?.views ?? [])].find(
    view => view.viewType === "background"
  );
  return background?.xulBrowser.browsingContext.currentWindowGlobal?.getActor(
    ACTOR_NAME
  );
}

function pause(delayMs) {
  return new Promise(resolve => lazy.setTimeout(resolve, delayMs));
}

export const HawkControl = {
  get toolName() {
    return BuiltInTools.get(EXTENSION_ID).name;
  },

  tabId(tab) {
    return lazy.ExtensionParent.apiManager.global.tabTracker.getId(tab);
  },

  async query(message, details = {}) {
    const actor = backgroundActor();
    if (!actor) {
      throw new Error("uBlock Origin is not running");
    }
    return actor.sendQuery(message, details);
  },

  async status(url = "") {
    try {
      return await this.query("Hawk:Status", { url });
    } catch (error) {
      console.warn("Site fixer: uBlock Origin is unavailable", error);
      return UNAVAILABLE;
    }
  },

  async statusWhenReady() {
    for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
      if (backgroundActor()) {
        const status = await this.status();
        if (status.ready) {
          return status;
        }
      }
      await pause(READY_INTERVAL_MS);
    }
    return UNAVAILABLE;
  },

  apply(changes) {
    return this.query("Hawk:Apply", changes);
  },

  persist(changes) {
    return this.query("Hawk:Persist", changes);
  },

  forget(changes) {
    return this.query("Hawk:Forget", changes);
  },

  readLog(tab) {
    return this.query("Hawk:ReadLog", { tabId: this.tabId(tab) });
  },

  closeLog() {
    return this.query("Hawk:CloseLog");
  },

  listNames(rawFilter) {
    return this.query("Hawk:ListNames", { rawFilter }).catch(() => []);
  },
};
