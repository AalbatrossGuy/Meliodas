import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { SEARCH_RULES_CHANGED, SiteRules } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs"
);
const { SearchCounts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassearch/SearchCounts.sys.mjs"
);

const LEVEL_LABELS = {
  raised: "search-rule-raised",
  lowered: "search-rule-lowered",
  hidden: "search-rule-hidden",
};

window.MozXULElement.insertFTLIfNeeded("browser/meliodasSearch.ftl");

Preferences.addAll([{ id: "meliodas.search.suggest", type: "bool" }]);

Preferences.addSetting({ id: "searchSuggest", pref: "meliodas.search.suggest" });

function ruleItem({ site, level }) {
  return {
    key: site,
    control: "moz-box-item",
    iconSrc: `page-icon:https://${site}/`,
    l10nId: LEVEL_LABELS[level],
    l10nArgs: { site },
    options: [
      {
        key: `${site}-reset`,
        control: "moz-button",
        iconSrc: "chrome://global/skin/icons/delete.svg",
        l10nId: "search-rule-reset",
        controlAttrs: { slot: "actions", action: "reset", value: site },
      },
    ],
  };
}

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "searchRules";

    async visible() {
      await SiteRules.init();
      return SiteRules.list().length > 0;
    }

    async getControlConfig() {
      await SiteRules.init();
      const rules = SiteRules.list().toSorted((first, second) =>
        first.site.localeCompare(second.site)
      );
      return { options: rules.map(ruleItem) };
    }

    onUserClick({ target }) {
      if (target.getAttribute("action") === "reset") {
        SiteRules.set(target.getAttribute("value"), "normal");
      }
    }

    setup() {
      Services.obs.addObserver(this.emitChange, SEARCH_RULES_CHANGED);
      return () =>
        Services.obs.removeObserver(this.emitChange, SEARCH_RULES_CHANGED);
    }
  }
);

Preferences.addSetting({
  id: "searchForget",
  async onUserClick() {
    await SearchCounts.init();
    SearchCounts.forgetLearned();
  },
});

SettingGroupManager.registerGroups({
  searchTuning: {
    l10nId: "search-tuning-group",
    headingLevel: 2,
    items: [
      {
        id: "searchSuggest",
        l10nId: "search-suggest-toggle",
        control: "moz-toggle",
      },
      {
        id: "searchRules",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
      {
        id: "searchForget",
        l10nId: "search-forget-button",
        control: "moz-button",
      },
    ],
  },
});
