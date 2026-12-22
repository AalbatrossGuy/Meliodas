import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { SITE_CODE_CHANGED, SiteCode } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/SiteCode.sys.mjs"
);

window.MozXULElement.insertFTLIfNeeded("browser/meliodasEditor.ftl");

function actionButton(action, record, l10nId) {
  const { site, language } = record;
  return {
    key: `${site}-${language}-${action}`,
    control: "moz-button",
    l10nId,
    l10nArgs: { site, language },
    controlAttrs: {
      slot: "actions",
      action,
      value: JSON.stringify([site, language]),
    },
  };
}

function codeItem(record) {
  const { site, language, isOn } = record;
  return {
    key: `${site}-${language}`,
    control: "moz-box-item",
    iconSrc: `page-icon:https://${site}/`,
    controlAttrs: { label: site, description: language },
    options: [
      isOn
        ? actionButton("off", record, "editor-kept-code-turn-off")
        : actionButton("on", record, "editor-kept-code-turn-on"),
      actionButton("delete", record, "editor-kept-code-delete"),
    ],
  };
}

const NOTHING_KEPT = {
  key: "none",
  control: "moz-box-item",
  l10nId: "editor-kept-code-none",
};

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "editorKeptCode";

    async getControlConfig() {
      await SiteCode.init();
      const items = SiteCode.list().map(codeItem);
      return { options: items.length ? items : [NOTHING_KEPT] };
    }

    onUserClick({ target }) {
      const action = target.getAttribute("action");
      if (!action) {
        return;
      }
      const [site, language] = JSON.parse(target.getAttribute("value"));
      if (action === "delete") {
        SiteCode.remove(site, language).catch(console.error);
      } else {
        SiteCode.switch(site, language, action === "on").catch(console.error);
      }
    }

    setup() {
      Services.obs.addObserver(this.emitChange, SITE_CODE_CHANGED);
      return () =>
        Services.obs.removeObserver(this.emitChange, SITE_CODE_CHANGED);
    }
  }
);

SettingGroupManager.registerGroups({
  meliodasEditor: {
    l10nId: "editor-kept-code-group",
    headingLevel: 2,
    items: [
      {
        id: "editorKeptCode",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
    ],
  },
});
