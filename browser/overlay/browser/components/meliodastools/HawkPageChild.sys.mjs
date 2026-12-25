import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";

const EXTENSION_ID = "uBlock0@raymondhill.net";
const TITLES = new Map([
  ["/dashboard.html", "hawk-page-settings"],
  ["/logger-ui.html", "hawk-page-log"],
  ["/support.html", "hawk-page-report"],
  ["/document-blocked.html", "hawk-page-blocked"],
  ["/asset-viewer.html", "hawk-page-list"],
  ["/code-viewer.html", "hawk-page-code"],
  ["/advanced-settings.html", "hawk-page-advanced"],
]);

const icon = {
  url: null,

  async load(path) {
    if (!this.url) {
      const response = await fetch(path);
      const image = (await response.text()).replace("context-fill", "#6f8093");
      this.url = `data:image/svg+xml,${encodeURIComponent(image)}`;
    }
    return this.url;
  },
};

export class HawkPageChild extends JSWindowActorChild {
  handleEvent({ type }) {
    const { host, protocol } = this.contentWindow.location;
    const isHawk =
      protocol === "moz-extension:" &&
      WebExtensionPolicy.getByHostname(host)?.id === EXTENSION_ID;
    if (!isHawk || !BuiltInTools.get(EXTENSION_ID).hasOwnLook) {
      return;
    }
    if (type === "DOMWindowCreated") {
      this.loadStylesheets();
    } else {
      this.rename();
    }
  }

  loadStylesheets() {
    const { windowUtils } = this.contentWindow;
    for (const sheet of BuiltInTools.pageStylesheets(EXTENSION_ID)) {
      windowUtils.loadSheetUsingURIString(sheet, windowUtils.AUTHOR_SHEET);
    }
  }

  rename() {
    const titleId = TITLES.get(this.contentWindow.location.pathname);
    if (!titleId || this.contentWindow.parent !== this.contentWindow) {
      return;
    }
    const { document } = this.contentWindow;
    const { name, realName, icon: iconPath } = BuiltInTools.get(EXTENSION_ID);
    const l10n = new Localization(["browser/meliodasHawk.ftl"], true);
    document.title = l10n.formatValueSync(titleId, { tool: name });
    this.showIcon(document, iconPath);
    this.showBrand(document, {
      name,
      credit: l10n.formatValueSync("hawk-credit", { tool: realName }),
    });
  }

  async showIcon(document, path) {
    const url = await icon.load(path);
    const link = document.querySelector("link[rel='icon']");
    if (link) {
      link.type = "image/svg+xml";
      link.href = url;
    }
  }

  showBrand(document, { name, credit }) {
    const navigation = document.querySelector("#dashboard-nav");
    const logo = navigation?.querySelector(".logo");
    if (!logo) {
      return;
    }
    logo.textContent = name;
    const note = document.createElement("p");
    note.className = "hawk-credit";
    note.textContent = credit;
    navigation.append(note);
  }
}
