import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";
import "chrome://browser/content/preferences/config/built-in-tools.mjs";
import "chrome://browser/content/preferences/config/passwords-autofill.mjs";

const { BuiltInTools } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs"
);

const { passwordTool } = BuiltInTools;

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

const MELPASS = "melpass";
const BUILT_IN = "built-in";

Preferences.addAll([
  { id: "meliodas.passwords.manager", type: "string" },
]);
Preferences.addSetting({
  id: "passwordManager",
  pref: "meliodas.passwords.manager",
});

function addPartFor(manager, id) {
  Preferences.addSetting({
    id,
    deps: ["passwordManager"],
    visible: ({ passwordManager }) => passwordManager.value === manager,
  });
}

addPartFor(MELPASS, "ownPasswords");
addPartFor(BUILT_IN, "builtInPasswordsPart");
addPartFor(BUILT_IN, "builtInFormsPart");

const PRIMARY_PASSWORD_STATUS = {
  key: "primaryPasswordOnStatus",
  control: "span",
  controlAttrs: { class: "primary-pw-status" },
  options: [
    {
      key: "primaryPasswordOnIcon",
      control: "img",
      controlAttrs: {
        src: "chrome://global/skin/icons/check-filled.svg",
        alt: "",
        class: "primary-pw-status-icon",
      },
    },
    {
      key: "primaryPasswordOnLabel",
      control: "span",
      l10nId: "forms-primary-pw-on-2",
    },
  ],
};

const BUILT_IN_PASSWORDS = [
  {
    id: "savePasswords",
    l10nId: "forms-ask-to-save-passwords",
    items: [
      {
        id: "managePasswordExceptions",
        l10nId: "forms-manage-password-exceptions",
        control: "moz-box-button",
      },
      {
        id: "fillUsernameAndPasswords",
        l10nId: "forms-fill-usernames-and-passwords-2",
      },
      { id: "suggestStrongPasswords", l10nId: "forms-suggest-passwords" },
    ],
  },
  { id: "requireOSAuthForPasswords", l10nId: "forms-os-reauth-2" },
  {
    id: "manageSavedPasswords",
    l10nId: "forms-saved-passwords-2",
    control: "moz-box-link",
  },
];

const BUILT_IN_FORMS = [
  {
    id: "saveAndFillPayments",
    l10nId: "autofill-payment-methods-checkbox-message-2",
  },
  {
    id: "savedPaymentsButton",
    loadPane: "managePayments",
    l10nId: "autofill-payment-methods-manage-payments-button",
    control: "moz-box-button",
  },
  {
    id: "saveAndFillAddresses",
    l10nId: "autofill-addresses-checkbox-message",
  },
  {
    id: "savedAddressesButton",
    loadPane: "manageAddresses",
    l10nId: "autofill-addresses-manage-addresses-button",
    control: "moz-box-button",
  },
];

function choice(value, l10nId) {
  return {
    value,
    l10nId,
    l10nArgs: { tool: passwordTool.name, realName: passwordTool.realName },
  };
}

function builtInGroup(l10nId, partId, items) {
  return {
    l10nId,
    headingLevel: 2,
    items: [{ id: partId, control: "moz-fieldset", items }],
  };
}

SettingGroupManager.registerGroups({
  passwordManager: {
    l10nId: "look-password-manager",
    headingLevel: 2,
    items: [
      {
        id: "passwordManager",
        control: "moz-radio-group",
        options: [
          choice(MELPASS, "look-password-manager-own"),
          choice(BUILT_IN, "look-password-manager-built-in"),
        ],
      },
    ],
  },
  builtInPasswords: builtInGroup(
    "look-built-in-passwords",
    "builtInPasswordsPart",
    BUILT_IN_PASSWORDS
  ),
  builtInForms: builtInGroup(
    "look-built-in-forms",
    "builtInFormsPart",
    BUILT_IN_FORMS
  ),
  ownPasswords: {
    l10nId: "look-own-passwords",
    l10nArgs: { tool: passwordTool.name },
    headingLevel: 2,
    items: [
      {
        id: "ownPasswords",
        control: "moz-box-group",
        items: [
          {
            id: `builtInTool${passwordTool.name}`,
            l10nId: "built-in-tools-item",
            l10nArgs: { name: "", realName: "", credit: "", version: "" },
            control: "moz-box-button",
            iconSrc: passwordTool.icon,
          },
        ],
      },
    ],
  },
  primaryPassword: {
    l10nId: "look-primary-password",
    headingLevel: 2,
    items: [
      {
        id: "primaryPasswordNotSet",
        control: "moz-box-group",
        items: [
          {
            id: "addPrimaryPassword",
            l10nId: "forms-primary-pw-set",
            control: "moz-box-button",
          },
        ],
      },
      {
        id: "primaryPasswordSet",
        control: "moz-box-group",
        items: [
          {
            id: "statusPrimaryPassword",
            control: "moz-box-item",
            options: [
              PRIMARY_PASSWORD_STATUS,
              {
                key: "turnOffPrimaryPassword",
                id: "turnOffPrimaryPassword",
                l10nId: "forms-primary-pw-turn-off",
                control: "moz-button",
                slot: "actions",
              },
            ],
          },
          {
            id: "changePrimaryPassword",
            l10nId: "forms-primary-pw-change-2",
            control: "moz-box-button",
          },
        ],
      },
    ],
  },
});
