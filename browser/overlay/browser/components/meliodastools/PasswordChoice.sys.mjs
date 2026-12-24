const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
  BuiltInTools:
    "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs",
});

const CHOICE_PREF = "meliodas.passwords.manager";
const BUILT_IN = "built-in";
const PAUSED_SITES_PREF = "meliodas.handover.pausedSites";
const BUILT_IN_PREFS = [
  "signon.rememberSignons",
  "signon.autofillForms",
  "signon.generation.enabled",
  "extensions.formautofill.addresses.enabled",
  "extensions.formautofill.creditCards.enabled",
];

function applyPreferences(isBuiltIn) {
  const defaults = Services.prefs.getDefaultBranch("");
  for (const name of BUILT_IN_PREFS) {
    Services.prefs.unlockPref(name);
    defaults.setBoolPref(name, isBuiltIn);
    if (!isBuiltIn) {
      Services.prefs.lockPref(name);
    }
  }
}

export const PasswordChoice = {
  get isBuiltIn() {
    return Services.prefs.getStringPref(CHOICE_PREF, "") === BUILT_IN;
  },

  init() {
    applyPreferences(this.isBuiltIn);
    Services.prefs.addObserver(CHOICE_PREF, this);
    lazy.AddonManager.addAddonListener(this);
    this.matchExtension().catch(console.error);
  },

  onInstalled({ id }) {
    if (id === lazy.BuiltInTools.passwordTool.extensionId) {
      this.matchExtension().catch(console.error);
    }
  },

  observe() {
    applyPreferences(this.isBuiltIn);
    this.matchExtension().catch(console.error);
  },

  async matchExtension() {
    const { extensionId } = lazy.BuiltInTools.passwordTool;
    const addon = await lazy.AddonManager.getAddonByID(extensionId);
    if (!addon || addon.userDisabled === this.isBuiltIn) {
      return;
    }
    await (this.isBuiltIn ? addon.disable() : addon.enable());
  },

  canOpen() {
    return this.isBuiltIn || Boolean(lazy.BuiltInTools.passwordsAction());
  },

  open(win) {
    if (this.isBuiltIn) {
      win.openTrustedLinkIn("about:logins", "tab");
      return;
    }
    lazy.BuiltInTools.passwordsAction()?.triggerAction(win);
  },

  isPausedOn(origin) {
    const sites = Services.prefs.getStringPref(PAUSED_SITES_PREF, "");
    const host = sites && URL.parse(origin)?.hostname;
    return (
      Boolean(host) &&
      sites
        .split(",")
        .some(site => host === site || host.endsWith(`.${site}`))
    );
  },
};
