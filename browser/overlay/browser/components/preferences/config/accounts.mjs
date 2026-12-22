import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { Accounts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs"
);

const ACCOUNTS_PAGE = "about:meliodas-accounts";
const MONTH_CHOICES = [6, 12, 24];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasAccounts.ftl");

Preferences.addAll([
  { id: "meliodas.accounts.enabled", type: "bool" },
  { id: "meliodas.accounts.unusedMonths", type: "int" },
]);

Preferences.addSetting({
  id: "accountsRecord",
  pref: "meliodas.accounts.enabled",
});

Preferences.addSetting({
  id: "accountsUnusedMonths",
  pref: "meliodas.accounts.unusedMonths",
});

Preferences.addSetting({
  id: "accountsOpen",
  onUserClick: () =>
    window.browsingContext.topChromeWindow.openTrustedLinkIn(
      ACCOUNTS_PAGE,
      "tab"
    ),
});

Preferences.addSetting({
  id: "accountsClear",
  async onUserClick() {
    const [title, text] = await document.l10n.formatValues([
      { id: "accounts-clear-title" },
      { id: "accounts-clear-text" },
    ]);
    const answer = await Services.prompt.asyncConfirm(
      window.browsingContext,
      Services.prompt.MODAL_TYPE_CONTENT,
      title,
      text
    );
    if (answer.get("ok")) {
      await Accounts.clearAll();
    }
  },
});

SettingGroupManager.registerGroups({
  accounts: {
    l10nId: "accounts-group",
    headingLevel: 2,
    items: [
      {
        id: "accountsRecord",
        l10nId: "accounts-record-toggle",
        control: "moz-toggle",
      },
      {
        id: "accountsUnusedMonths",
        l10nId: "accounts-unused-select",
        control: "moz-select",
        options: MONTH_CHOICES.map(months => ({
          value: months,
          l10nId: "accounts-unused-option",
          l10nArgs: { months },
        })),
      },
      {
        id: "accountsOpen",
        l10nId: "accounts-open-button",
        control: "moz-box-button",
      },
      {
        id: "accountsClear",
        l10nId: "accounts-clear-button",
        control: "moz-button",
      },
    ],
  },
});
