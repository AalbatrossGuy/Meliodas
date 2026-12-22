import {
  forgetChoices,
  permissionRows,
} from "moz-src:///browser/components/meliodaslook/SitePermissionRows.sys.mjs";
import { siteName } from "moz-src:///browser/components/meliodaslook/SiteName.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  DownloadUtils: "resource://gre/modules/DownloadUtils.sys.mjs",
  SiteDataManager: "resource:///modules/SiteDataManager.sys.mjs",
});

const HTML = "http://www.w3.org/1999/xhtml";
const POPUP_ID = "trustpanel-popup";
const INSECURE_ADDRESS_STATES = new Set(["cert-error-page", "net-error-page"]);
const SIZES_STAY_FRESH_MS = 60 * 1000;

let sizesReadAt = 0;

async function readSizes() {
  if (Date.now() - sizesReadAt < SIZES_STAY_FRESH_MS) {
    return;
  }
  sizesReadAt = Date.now();
  await lazy.SiteDataManager.updateSites();
}

function connectionKind(window) {
  const browser = window.gBrowser.selectedBrowser;
  const shown = window.document.getElementById(POPUP_ID).getAttribute("connection");
  const { STATE_IS_BROKEN } = Ci.nsIWebProgressListener;
  if (shown === "cert-error-page" || shown === "net-error-page") {
    return "certificate";
  }
  if (browser.securityUI?.state & STATE_IS_BROKEN) {
    return "mixed";
  }
  if (shown === "file") {
    return "file";
  }
  if (shown === "chrome") {
    return "own";
  }
  if (shown === "extension") {
    return "extension";
  }
  return shown?.startsWith("secure") ? "secure" : "insecure";
}

class SiteInfo {
  #window;
  #popup;
  #parts;

  constructor(window, popup) {
    this.#window = window;
    this.#popup = popup;
    this.#parts = this.#build();
  }

  #element(tag, className) {
    const element = this.#window.document.createElementNS(HTML, tag);
    element.className = className;
    return element;
  }

  #find(id) {
    return this.#popup.querySelector(`#${id}`);
  }

  #build() {
    const title = this.#element("span", "meliodas-connection-title");
    const site = this.#element("span", "meliodas-connection-site");
    const words = this.#element("div", "meliodas-connection-words");
    words.append(title, site);
    this.#find("trustpanel-popup-connection").append(words);
    const permissions = this.#element("div", "meliodas-site-permissions");
    this.#find("trustpanel-header-row").after(
      permissions,
      this.#find("trustpanel-clear-cookies-footer")
    );
    return { title, site, permissions };
  }

  show() {
    const browser = this.#window.gBrowser.selectedBrowser;
    this.#showConnection(browser);
    this.#showPermissions(browser);
    this.#showDataSize(browser.currentURI);
  }

  #showConnection(browser) {
    const { document } = this.#window;
    const { title, site } = this.#parts;
    const kind = connectionKind(this.#window);
    this.#popup.setAttribute("meliodas-connection", kind);
    document.l10n.setAttributes(title, `site-connection-${kind}`);
    const state = this.#popup.getAttribute("connection");
    const { text } = siteName(browser);
    site.textContent = INSECURE_ADDRESS_STATES.has(state)
      ? browser.currentURI.spec
      : (text ?? browser.currentURI.spec);
    site.title = site.textContent;
  }

  #showPermissions(browser) {
    const { permissions } = this.#parts;
    const isWebPage = /^https?$/.test(browser.currentURI.scheme);
    permissions.hidden = !isWebPage;
    if (!isWebPage) {
      return;
    }
    permissions.replaceChildren(
      ...permissionRows(browser).map((row, position) =>
        this.#permissionRow(browser, row, position)
      )
    );
  }

  #forget(browser, decided, position) {
    const { permissions } = this.#parts;
    const hadFocus = permissions.contains(this.#window.document.activeElement);
    forgetChoices(browser, decided);
    this.#showPermissions(browser);
    const row = permissions.children[position];
    if (hadFocus && row) {
      row.tabIndex = -1;
      row.focus();
    }
  }

  #permissionRow(browser, row, position) {
    const { l10nId, label, icon, decided, state } = row;
    const { document } = this.#window;
    const element = this.#element(
      decided.length ? "button" : "div",
      `meliodas-permission meliodas-permission-${icon}`
    );
    const name = this.#element("span", "meliodas-permission-name");
    name.id = `meliodas-permission-name-${position}`;
    if (l10nId) {
      document.l10n.setAttributes(name, l10nId);
    } else {
      name.textContent = label;
    }
    const value = this.#element("span", "meliodas-permission-state");
    value.id = `meliodas-permission-state-${position}`;
    document.l10n.setAttributes(value, state);
    const picture = this.#element("span", "meliodas-permission-icon");
    element.append(picture, name, value);
    element.setAttribute("aria-labelledby", `${name.id} ${value.id}`);
    if (!decided.length) {
      element.setAttribute("role", "group");
      return element;
    }
    element.type = "button";
    document.l10n.setAttributes(element, "site-forget");
    element.addEventListener("click", () =>
      this.#forget(browser, decided, position)
    );
    return element;
  }

  async #showDataSize(uri) {
    const button = this.#find("trustpanel-clear-cookies-button");
    button.setAttribute("meliodas-size", "");
    if (!/^https?$/.test(uri.scheme)) {
      return;
    }
    const { SiteDataManager, DownloadUtils } = lazy;
    await readSizes();
    const host = SiteDataManager.getBaseDomainFromHost(uri.host);
    const site = await SiteDataManager.getSite(host);
    if (this.#window.gBrowser.selectedBrowser.currentURI !== uri) {
      return;
    }
    const bytes = site?.usage ?? 0;
    if (bytes) {
      button.setAttribute(
        "meliodas-size",
        DownloadUtils.convertByteUnits(bytes).join(" ")
      );
    }
  }
}

export const SiteInfoSetup = {
  setUpWindow(window) {
    if (!window.toolbar.visible) {
      return;
    }
    window.MozXULElement.insertFTLIfNeeded("browser/meliodasMenu.ftl");
    let siteInfo = null;
    window.addEventListener("popupshowing", event => {
      if (event.target.id !== POPUP_ID) {
        return;
      }
      siteInfo ??= new SiteInfo(window, event.target);
      siteInfo.show();
    });
  },
};
