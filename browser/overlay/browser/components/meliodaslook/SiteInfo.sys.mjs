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
  if (shown === "chrome" || shown === "extension") {
    return "own";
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
      ...permissionRows(browser).map(row => this.#permissionRow(browser, row))
    );
  }

  #permissionRow(browser, { l10nId, label, icon, decided, state }) {
    const { document } = this.#window;
    const row = this.#element(
      decided.length ? "button" : "div",
      `meliodas-permission meliodas-permission-${icon}`
    );
    const name = this.#element("span", "meliodas-permission-name");
    if (l10nId) {
      document.l10n.setAttributes(name, l10nId);
    } else {
      name.textContent = label;
    }
    const value = this.#element("span", "meliodas-permission-state");
    document.l10n.setAttributes(value, state);
    row.append(this.#element("span", "meliodas-permission-icon"), name, value);
    if (!decided.length) {
      return row;
    }
    row.type = "button";
    document.l10n.setAttributes(row, "site-forget");
    row.addEventListener("click", () => {
      forgetChoices(browser, decided);
      this.#showPermissions(browser);
    });
    return row;
  }

  async #showDataSize(uri) {
    const button = this.#find("trustpanel-clear-cookies-button");
    button.setAttribute("meliodas-size", "");
    if (!/^https?$/.test(uri.scheme)) {
      return;
    }
    const { SiteDataManager, DownloadUtils } = lazy;
    await SiteDataManager.updateSites();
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
