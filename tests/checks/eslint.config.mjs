import js from "@eslint/js";
import globals from "globals";

const browserInternals = Object.fromEntries(
  [
    "AppConstants",
    "BrowserCommands",
    "BrowserWindowTracker",
    "ChannelWrapper",
    "ChromeUtils",
    "ChromeWorker",
    "Cc",
    "Components",
    "Ci",
    "Cr",
    "Cu",
    "IOUtils",
    "JSWindowActorChild",
    "JSWindowActorParent",
    "L10nRegistry",
    "Localization",
    "MozXULElement",
    "PathUtils",
    "PrivateBrowsingUtils",
    "PlacesObservers",
    "PlacesVisitRemoved",
    "Services",
    "WebExtensionPolicy",
    "WindowGlobalParent",
    "XPCOMUtils",
    "gBrowser",
  ].map(name => [name, "readonly"])
);

export default [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...browserInternals },
    },
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrors: "none",
          varsIgnorePattern: "^_",
        },
      ],
      "no-useless-assignment": "off",
    },
  },
  {
    files: ["**/*.js", "**/*.cfg"],
    languageOptions: { sourceType: "script" },
  },
  {
    files: ["**/*.cfg", "**/autoconfig.js", "**/pref/*.js"],
    languageOptions: {
      globals: {
        defaultPref: "readonly",
        getPref: "readonly",
        lockPref: "readonly",
        pref: "readonly",
      },
    },
  },
  {
    files: ["tests/unit/**", "tests/checks/**", "browser/scripts/**"],
    languageOptions: { globals: globals.node },
  },
];
