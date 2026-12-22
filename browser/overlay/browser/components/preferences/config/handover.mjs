import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { HandoverGuard } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodashandover/HandoverGuard.sys.mjs"
);
const { SITE_TRUST_CHANGED, SiteTrust } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodashandover/SiteTrust.sys.mjs"
);

window.MozXULElement.insertFTLIfNeeded("browser/meliodasHandover.ftl");

Preferences.addAll([{ id: "meliodas.handover.enabled", type: "bool" }]);

Preferences.addSetting({
  id: "handoverEnabled",
  pref: "meliodas.handover.enabled",
});

function pausedSiteItem({ site }) {
  return {
    key: site,
    control: "moz-box-item",
    iconSrc: `page-icon:https://${site}/`,
    l10nId: "handover-paused-site",
    l10nArgs: { site },
    options: [
      {
        key: `${site}-trust`,
        control: "moz-button",
        l10nId: "handover-trust-button",
        controlAttrs: { slot: "actions", action: "trust", value: site },
      },
    ],
  };
}

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "handoverPausedSites";

    async visible() {
      await SiteTrust.init();
      return SiteTrust.paused().length > 0;
    }

    async getControlConfig() {
      await SiteTrust.init();
      return { options: SiteTrust.paused().map(pausedSiteItem) };
    }

    onUserClick({ target }) {
      if (target.getAttribute("action") === "trust") {
        HandoverGuard.trust(target.getAttribute("value"));
      }
    }

    setup() {
      Services.obs.addObserver(this.emitChange, SITE_TRUST_CHANGED);
      return () =>
        Services.obs.removeObserver(this.emitChange, SITE_TRUST_CHANGED);
    }
  }
);

SettingGroupManager.registerGroups({
  handover: {
    l10nId: "handover-group",
    headingLevel: 2,
    items: [
      {
        id: "handoverEnabled",
        l10nId: "handover-toggle",
        control: "moz-toggle",
      },
      {
        id: "handoverPausedSites",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
    ],
  },
});
