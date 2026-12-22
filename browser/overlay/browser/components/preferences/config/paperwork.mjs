import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { Paperwork } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/Paperwork.sys.mjs"
);
const { PAPERWORK_CHANGED, PaperworkStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs"
);

const CONNECT_PAGE = "chrome://browser/content/meliodaspaperwork/connect.html";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasPaperwork.ftl");

Preferences.addAll([{ id: "meliodas.paperwork.enabled", type: "bool" }]);

Preferences.addSetting({
  id: "paperworkEnabled",
  pref: "meliodas.paperwork.enabled",
});

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "paperworkConnect";

    async getControlConfig() {
      await PaperworkStore.init();
      const address = PaperworkStore.connection?.address;
      return {
        l10nId: address
          ? "paperwork-connected-button"
          : "paperwork-connect-button",
        l10nArgs: { address: address ?? "" },
      };
    }

    onUserClick() {
      window.gSubDialog.open(CONNECT_PAGE);
    }

    setup() {
      Services.obs.addObserver(this.emitChange, PAPERWORK_CHANGED);
      return () =>
        Services.obs.removeObserver(this.emitChange, PAPERWORK_CHANGED);
    }
  }
);

Preferences.addSetting({
  id: "paperworkAskAgain",
  onUserClick: () => PaperworkStore.askEverywhere(),
});

Preferences.addSetting({
  id: "paperworkDisconnect",
  async onUserClick() {
    await PaperworkStore.disconnect();
    Paperwork.update();
  },
});

SettingGroupManager.registerGroups({
  paperwork: {
    l10nId: "paperwork-group",
    headingLevel: 2,
    items: [
      {
        id: "paperworkEnabled",
        l10nId: "paperwork-enabled",
        control: "moz-toggle",
      },
      {
        id: "paperworkConnect",
        l10nId: "paperwork-connect-button",
        l10nArgs: { address: "" },
        control: "moz-box-button",
      },
      {
        id: "paperworkAskAgain",
        l10nId: "paperwork-ask-again",
        control: "moz-button",
      },
      {
        id: "paperworkDisconnect",
        l10nId: "paperwork-disconnect",
        control: "moz-button",
      },
    ],
  },
});
