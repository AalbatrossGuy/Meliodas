import { FORM_ACTION_EVENTS } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DraftStore: "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs",
  FormsMenu: "moz-src:///browser/components/meliodasforms/FormsMenu.sys.mjs",
});

const ACTOR_NAME = "MeliodasForms";
const DRAFTS_PREF = "meliodas.forms.draftNet";
const KEEP_PREF = "meliodas.forms.keepDrafts";
const FEATURE_PREFS = [
  DRAFTS_PREF,
  "meliodas.forms.whyWontSend",
  "meliodas.forms.cutOffWarning",
  "meliodas.forms.pasteAnyway",
];

const ACTOR_OPTIONS = {
  parent: {
    esModuleURI:
      "moz-src:///browser/components/meliodasforms/FormsParent.sys.mjs",
  },
  child: {
    esModuleURI:
      "moz-src:///browser/components/meliodasforms/FormsChild.sys.mjs",
    events: {
      ...FORM_ACTION_EVENTS,
      input: { capture: true, wantUntrusted: true },
      focusin: { capture: true },
      paste: { capture: true },
      contextmenu: { capture: true },
      MozInvalidForm: {},
      pagehide: { createActor: false },
    },
  },
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  safeForUntrustedWebProcess: true,
};

export const Forms = {
  actorRegistered: false,

  init() {
    const defaults = Services.prefs.getDefaultBranch("");
    for (const pref of FEATURE_PREFS) {
      defaults.setBoolPref(pref, true);
    }
    defaults.setBoolPref(KEEP_PREF, false);
    for (const pref of [...FEATURE_PREFS, KEEP_PREF]) {
      Services.prefs.addObserver(pref, this);
    }
    this.updateActor();
    lazy.FormsMenu.init();
  },

  observe(_subject, _topic, pref) {
    if (pref === KEEP_PREF) {
      lazy.DraftStore.persistenceChanged().catch(console.error);
      return;
    }
    if (pref === DRAFTS_PREF && !Services.prefs.getBoolPref(DRAFTS_PREF)) {
      lazy.DraftStore.clear().catch(console.error);
    }
    this.updateActor();
  },

  updateActor() {
    const isEnabled = FEATURE_PREFS.some(pref =>
      Services.prefs.getBoolPref(pref)
    );
    if (isEnabled === this.actorRegistered) {
      return;
    }
    this.actorRegistered = isEnabled;
    if (isEnabled) {
      ChromeUtils.registerWindowActor(ACTOR_NAME, ACTOR_OPTIONS);
    } else {
      ChromeUtils.unregisterWindowActor(ACTOR_NAME);
    }
  },
};
