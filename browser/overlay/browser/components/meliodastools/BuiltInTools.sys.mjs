const CONTENT_ROOT = "chrome://browser/content/meliodastools";

const TOOLS = [
  {
    extensionId: "uBlock0@raymondhill.net",
    name: "Hawk",
    realName: "uBlock Origin",
    credit: "Raymond Hill and contributors",
    icon: `${CONTENT_ROOT}/icons/hawk.svg`,
    stateIcons: [
      { marker: "-off.", icon: `${CONTENT_ROOT}/icons/hawk-off.svg` },
    ],
    panelStylesheet: `${CONTENT_ROOT}/hawk-panel.css`,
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

const PANEL_COLORS = {
  "--meliodas-panel-background": "--panel-background-color",
  "--meliodas-panel-text": "--panel-text-color",
  "--meliodas-panel-accent": "--color-accent-primary",
};

function widgetId(tool) {
  const safeId = tool.extensionId.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  return `${safeId}-browser-action`;
}

function themeColorSheet(document) {
  const probe = document.createXULElement("box");
  document.documentElement.append(probe);
  const declarations = Object.entries(PANEL_COLORS).map(([name, token]) => {
    probe.style.color = `var(${token})`;
    return `${name}:${document.defaultView.getComputedStyle(probe).color}`;
  });
  probe.remove();
  const css = `:root{${declarations.join(";")}}`;
  return `data:text/css,${encodeURIComponent(css)}`;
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
      .join("; ");
  },

  panelStylesheets(extensionId, document) {
    const stylesheet = this.get(extensionId)?.panelStylesheet;
    return stylesheet ? [themeColorSheet(document), stylesheet] : [];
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
