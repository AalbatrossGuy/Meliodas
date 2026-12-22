import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { SITE_FIXES_CHANGED, SiteExceptions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs"
);
const { siteOf } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs"
);
const { describeFix } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/SiteFixerText.sys.mjs"
);

window.MozXULElement.insertFTLIfNeeded("browser/meliodasSiteFixer.ftl");

function fixItem(fix) {
  const site = siteOf(fix);
  return {
    key: fix.id,
    control: "moz-box-item",
    iconSrc: `page-icon:https://${site}/`,
    controlAttrs: { label: site, description: describeFix(fix) },
    options: [
      {
        key: `${fix.id}-remove`,
        control: "moz-button",
        iconSrc: "chrome://global/skin/icons/delete.svg",
        l10nId: "site-fixes-remove-button",
        controlAttrs: { slot: "actions", action: "remove", value: fix.id },
      },
    ],
  };
}

async function sortedFixes() {
  await SiteExceptions.init();
  return SiteExceptions.list().sort((first, second) =>
    siteOf(first).localeCompare(siteOf(second))
  );
}

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "siteFixesList";

    fixes;

    beforeRefresh() {
      this.fixes = sortedFixes();
    }

    async visible() {
      return Boolean((await this.fixes).length);
    }

    async getControlConfig() {
      return { options: (await this.fixes).map(fixItem) };
    }

    onUserClick({ target }) {
      if (target.getAttribute("action") === "remove") {
        SiteExceptions.remove(target.getAttribute("value"));
      }
    }

    setup() {
      Services.obs.addObserver(this.emitChange, SITE_FIXES_CHANGED);
      return () =>
        Services.obs.removeObserver(this.emitChange, SITE_FIXES_CHANGED);
    }
  }
);

SettingGroupManager.registerGroups({
  siteFixes: {
    l10nId: "site-fixes-group",
    headingLevel: 2,
    items: [
      {
        id: "siteFixesList",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
    ],
  },
});
