const CONTENT_ROOT = "chrome://browser/content/meliodastools";
const LOGOS = "chrome://browser/content/meliodaslook/logos";
const TOKENS_STYLESHEET = "chrome://browser/content/meliodaslook/tokens.css";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  ExtensionParent: "resource://gre/modules/ExtensionParent.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PANEL_WAIT_LIMIT_MS = 600;
const PASSWORD_TOOL_ID = "{446900e4-71c2-419f-a6a7-df9c091e268b}";

let isPanelActorRegistered = false;

class Tool {
  constructor(details) {
    Object.assign(this, details);
  }

  get hasOwnLook() {
    return Services.prefs.getBoolPref(this.lookPref, true);
  }

  get name() {
    return this.hasOwnLook ? this.ownName : this.realName;
  }

  get icon() {
    return this.hasOwnLook ? this.ownIcon : this.realLogo;
  }
}

const TOOLS = [
  {
    extensionId: "uBlock0@raymondhill.net",
    ownName: "MelGuard",
    lookPref: "meliodas.tools.styleMelGuard",
    realName: "uBlock Origin",
    credit: "Raymond Hill and contributors",
    realLogo: `${LOGOS}/ublock-origin.svg`,
    ownIcon: `${CONTENT_ROOT}/icons/hawk.svg`,
    stateIcons: [
      {
        marker: "-off.",
        icon: `${CONTENT_ROOT}/icons/hawk-off.svg`,
        word: "Off",
      },
    ],
    panelActor: "HawkPanel",
    panelStylesheets: [
      `${CONTENT_ROOT}/hawk-panel.css`,
      `${CONTENT_ROOT}/hawk-panel-tiles.css`,
    ],
    pageStylesheets: [
      `${CONTENT_ROOT}/hawk-page-colors.css`,
      `${CONTENT_ROOT}/hawk-page.css`,
      `${CONTENT_ROOT}/hawk-log.css`,
    ],
    settingsPage: "dashboard.html",
  },
  {
    extensionId: PASSWORD_TOOL_ID,
    ownName: "MelPass",
    lookPref: "meliodas.tools.styleMelPass",
    realName: "Bitwarden",
    credit: "Bitwarden Inc.",
    realLogo: `${LOGOS}/bitwarden.svg`,
    ownIcon: `${CONTENT_ROOT}/icons/boar.svg`,
    stateIcons: [
      { marker: "_locked", icon: `${CONTENT_ROOT}/icons/boar-locked.svg` },
      { marker: "_gray", icon: `${CONTENT_ROOT}/icons/boar-signed-out.svg` },
    ],
    panelStylesheets: [`${CONTENT_ROOT}/melpass-panel.css`],
    pageStylesheets: [
      `${CONTENT_ROOT}/melpass-colors.css`,
      `${CONTENT_ROOT}/melpass-page.css`,
    ],
    settingsPage: "popup/index.html?uilocation=tab#/tabs/settings",
  },
].map(details => new Tool(details));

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

function redrawTool(tool) {
  const { extensionId } = tool;
  const extension = WebExtensionPolicy.getByID(extensionId)?.extension;
  if (!extension) {
    return;
  }
  const { apiManager } = lazy.ExtensionParent;
  const button = apiManager.global.browserActionFor?.(extension);
  for (const window of Services.wm.getEnumerator("navigator:browser")) {
    button?.updateWindow(window);
    window.document
      .getElementById(widgetId(tool))
      ?.setAttribute("label", tool.name);
    for (const tab of window.gBrowser.tabs) {
      if (tab.linkedBrowser.contentPrincipal.addonId === extensionId) {
        window.gBrowser.reloadTab(tab);
      }
    }
  }
}

const PAGES = [
  "dashboard",
  "settings",
  "3p-filters",
  "1p-filters",
  "dyna-rules",
  "whitelist",
  "support",
  "about",
  "advanced-settings",
  "asset-viewer",
  "code-viewer",
  "document-blocked",
  "logger-ui",
];

export const BuiltInTools = {
  all: TOOLS,

  init() {
    for (const tool of TOOLS) {
      Services.prefs.addObserver(tool.lookPref, () => redrawTool(tool));
    }
    ChromeUtils.registerWindowActor("HawkPage", {
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodastools/HawkPageChild.sys.mjs",
        events: { DOMWindowCreated: {}, DOMContentLoaded: {} },
      },
      allFrames: true,
      matches: PAGES.map(page => `moz-extension://*/${page}.html*`),
      remoteTypes: ["extension"],
    });
    ChromeUtils.registerWindowActor("MelPassPage", {
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodastools/MelPassPageChild.sys.mjs",
        events: { DOMWindowCreated: {}, DOMContentLoaded: {} },
      },
      matches: ["moz-extension://*/popup/index.html*"],
      remoteTypes: ["extension"],
    });
  },

  get(extensionId) {
    return TOOLS.find(tool => tool.extensionId === extensionId);
  },

  get passwordTool() {
    return this.get(PASSWORD_TOOL_ID);
  },

  passwordsAction() {
    const extension = WebExtensionPolicy.getByID(PASSWORD_TOOL_ID)?.extension;
    const { apiManager } = lazy.ExtensionParent;
    return extension && apiManager.global.browserActionFor?.(extension);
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
      .concat(state?.word ? `--meliodas-tool-word: "${state.word}"` : [])
      .join("; ");
  },

  hasOwnPanelLook(extensionId) {
    return Boolean(this.get(extensionId)?.hasOwnLook);
  },

  panelStylesheets(extensionId) {
    if (!this.hasOwnPanelLook(extensionId)) {
      return [];
    }
    const { panelActor, panelStylesheets } = this.get(extensionId);
    if (!panelActor) {
      return panelStylesheets;
    }
    registerPanelActor();
    return [TOKENS_STYLESHEET, ...panelStylesheets];
  },

  async finishedPanelSize(extensionId, browser, whenLoaded) {
    const { hasOwnLook, panelActor } = this.get(extensionId) ?? {};
    if (!hasOwnLook || !panelActor) {
      return null;
    }
    const size = whenLoaded
      .then(() =>
        browser.browsingContext.currentWindowGlobal
          .getActor(panelActor)
          .sendQuery("HawkPanel:FinishedSize")
      )
      .catch(() => null);
    const limit = new Promise(resolve =>
      lazy.setTimeout(resolve, PANEL_WAIT_LIMIT_MS, null)
    );
    return Promise.race([size, limit]);
  },

  pageStylesheets(extensionId) {
    return [TOKENS_STYLESHEET, ...this.get(extensionId).pageStylesheets];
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
