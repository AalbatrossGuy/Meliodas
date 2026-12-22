const CONTENT_ROOT = "chrome://browser/content/meliodastools";
const TOKENS_STYLESHEET = "chrome://browser/content/meliodaslook/tokens.css";

let isPanelActorRegistered = false;

const TOOLS = [
  {
    extensionId: "uBlock0@raymondhill.net",
    name: "Hawk",
    realName: "uBlock Origin",
    credit: "Raymond Hill and contributors",
    icon: `${CONTENT_ROOT}/icons/hawk.svg`,
    stateIcons: [
      {
        marker: "-off.",
        icon: `${CONTENT_ROOT}/icons/hawk-off.svg`,
        word: "Off",
      },
    ],
    panelStylesheets: [
      `${CONTENT_ROOT}/hawk-panel.css`,
      `${CONTENT_ROOT}/hawk-panel-tiles.css`,
    ],
    settingsPage: "dashboard.html",
  },
  {
    extensionId: "{446900e4-71c2-419f-a6a7-df9c091e268b}",
    name: "Boar",
    realName: "Bitwarden",
    credit: "Bitwarden Inc.",
    icon: `${CONTENT_ROOT}/icons/boar.svg`,
    stateIcons: [
      { marker: "_locked", icon: `${CONTENT_ROOT}/icons/boar-locked.svg` },
      { marker: "_gray", icon: `${CONTENT_ROOT}/icons/boar-signed-out.svg` },
    ],
    settingsPage: "popup/index.html?uilocation=tab#/tabs/settings",
  },
];

function widgetId(tool) {
  const safeId = tool.extensionId.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  return `${safeId}-browser-action`;
}

function registerPanelActor() {
  if (isPanelActorRegistered) {
    return;
  }
  isPanelActorRegistered = true;
  ChromeUtils.registerWindowActor("HawkPanel", {
    child: {
      esModuleURI:
        "moz-src:///browser/components/meliodastools/HawkPanelChild.sys.mjs",
      events: { DOMContentLoaded: {} },
    },
    matches: ["moz-extension://*/popup-fenix.html*"],
    remoteTypes: ["extension"],
  });
}

export const BuiltInTools = {
  all: TOOLS,

  get(extensionId) {
    return TOOLS.find(tool => tool.extensionId === extensionId);
  },

  isToolWidget(id) {
    return TOOLS.some(tool => widgetId(tool) === id);
  },

  buttonTitle(tool, extensionTitle) {
    return extensionTitle.replace(tool.realName, tool.name);
  },

  buttonStyle(tool, extensionIcon) {
    const iconPaths = JSON.stringify(extensionIcon);
    const state = tool.stateIcons.find(({ marker }) =>
      iconPaths.includes(marker)
    );
    const image = `url("${state?.icon ?? tool.icon}")`;
    return [
      "--webextension-toolbar-image",
      "--webextension-toolbar-image-dark",
      "--webextension-menupanel-image",
      "--webextension-menupanel-image-dark",
    ]
      .map(property => `${property}: ${image}`)
      .concat(`--meliodas-tool-word: "${state?.word ?? ""}"`)
      .join("; ");
  },

  hasOwnPanelLook(extensionId) {
    return Boolean(this.get(extensionId)?.panelStylesheets);
  },

  panelStylesheets(extensionId) {
    if (!this.hasOwnPanelLook(extensionId)) {
      return [];
    }
    registerPanelActor();
    return [TOKENS_STYLESHEET, ...this.get(extensionId).panelStylesheets];
  },

  openSettings(tool, win) {
    const policy = WebExtensionPolicy.getByID(tool.extensionId);
    if (!policy) {
      return;
    }
    win.openTrustedLinkIn(policy.getURL(tool.settingsPage), "tab", {
      triggeringPrincipal: policy.extension.principal,
    });
  },
};
