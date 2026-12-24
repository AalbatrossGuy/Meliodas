import {
  isConnectionSecure,
  safeTitle,
  siteName,
} from "moz-src:///browser/components/meliodaslook/SiteName.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddressSizes:
    "moz-src:///browser/components/meliodaslook/AddressSizes.sys.mjs",
  SmoothWidth: "moz-src:///browser/components/meliodaslook/SmoothWidth.sys.mjs",
  TabAddress: "moz-src:///browser/components/meliodaslook/TabAddress.sys.mjs",
});

const ADDRESS_STATES = ["pageproxystate", "focused", "open"];
const ICON_STATES = ["class", "hidden"];
const ICON_IDS = ["identity-box", "trust-icon-container"];
const CHIP_CHANGES = {
  attributeFilter: ["hidden"],
  characterData: true,
  childList: true,
  subtree: true,
};
const ICONS = "chrome://browser/content/meliodaslook/icons";

export class SiteChip {
  #window;
  #parts;

  constructor(window) {
    this.#window = window;
    this.#parts = this.#build();
    window.document.getElementById("urlbar-container").append(this.#parts.chip);
    window.document
      .getElementById("tabbrowser-tabbox")
      .before(this.#parts.strip);
    window.document
      .querySelector("#urlbar > .urlbar-input-container")
      .append(this.#parts.box);
    new lazy.TabAddress(window, () => this.#openSearchBox());
    window.gBrowser.addProgressListener(this);
    for (const type of ["TabSelect", "TabAttrModified"]) {
      window.gBrowser.tabContainer.addEventListener(type, this);
    }
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.#update();
    this.#smoothWidth();
    new lazy.AddressSizes(window);
  }

  handleEvent(event) {
    const { selectedTab } = this.#window.gBrowser;
    if (event.type === "TabSelect" || event.target === selectedTab) {
      this.#update();
    }
  }

  onLocationChange() {
    this.#update();
  }

  onSecurityChange() {
    this.#update();
  }

  onStateChange(progress, _request, flags) {
    const { STATE_START, STATE_STOP, STATE_IS_NETWORK } =
      Ci.nsIWebProgressListener;
    if (!progress.isTopLevel || !(flags & STATE_IS_NETWORK)) {
      return;
    }
    if (flags & STATE_START) {
      this.#showReload(true);
    } else if (flags & STATE_STOP) {
      this.#showReload(false);
    }
  }

  #smoothWidth() {
    const { chip, name, reload } = this.#parts;
    const { document } = this.#window;
    const urlbar = document.getElementById("urlbar");
    const island = document.getElementById("urlbar-container");
    const icons = ICON_IDS.map(id => document.getElementById(id));
    new lazy.SmoothWidth(chip, {
      watched: new Map([
        [chip, CHIP_CHANGES],
        [urlbar, { attributeFilter: ADDRESS_STATES }],
        ...icons.map(icon => [icon, { attributeFilter: ICON_STATES }]),
      ]),
      contentKey: () =>
        [
          name.textContent,
          reload.hidden,
          ...ADDRESS_STATES.map(state => `${urlbar.getAttribute(state)}`),
          ...icons.map(icon => `${icon.className} ${icon.hidden}`),
        ].join("\n"),
      measure: () => {
        const outer = island.getBoundingClientRect();
        const inner = chip.getBoundingClientRect();
        return this.#window.RTL_UI
          ? outer.right - inner.left
          : inner.right - outer.left;
      },
    });
  }

  #stop() {
    this.#window.gBrowser?.removeProgressListener(this);
  }

  #element(tag, id, properties = {}) {
    const element = this.#window.document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      tag
    );
    element.id = id;
    return Object.assign(element, properties);
  }

  #build() {
    const chip = this.#element("div", "meliodas-site");
    const open = this.#element("button", "meliodas-site-open");
    const favicon = this.#element("img", "meliodas-site-favicon", { alt: "" });
    const icon = this.#element("img", "meliodas-site-icon", { alt: "" });
    const nameBox = this.#element("span", "meliodas-site-name");
    const name = this.#element("bdi", "meliodas-site-name-text", { dir: "ltr" });
    const title = this.#element("span", "meliodas-site-title");
    const reload = this.#element("button", "meliodas-reload", {
      className: "meliodas-tool",
    });
    reload.append(this.#element("img", "meliodas-reload-icon", { alt: "" }));
    nameBox.append(name);
    open.append(favicon, icon, nameBox, title);
    open.addEventListener("click", () => this.#openSearchBox());
    reload.addEventListener("click", event => this.#reloadOrStop(event));
    chip.append(open, reload);
    const strip = this.#element("div", "meliodas-name-strip");
    return {
      chip,
      open,
      favicon,
      icon,
      name,
      title,
      reload,
      strip,
      ...this.#buildTabSite(),
      ...this.#buildBoxSite(),
    };
  }

  #buildTabSite() {
    const inTab = this.#element("span", "meliodas-tab-site");
    const nameBox = this.#element("span", "meliodas-tab-site-name");
    const tabName = this.#element("bdi", "meliodas-tab-site-text", { dir: "ltr" });
    const tabTitle = this.#element("span", "meliodas-tab-site-title");
    nameBox.append(tabName);
    inTab.append(nameBox, tabTitle);
    return { inTab, tabName, tabTitle };
  }

  #buildBoxSite() {
    const box = this.#element("span", "meliodas-box-site");
    const boxIcon = this.#element("img", "meliodas-box-site-icon", { alt: "" });
    const nameBox = this.#element("span", "meliodas-box-site-name");
    const boxName = this.#element("bdi", "meliodas-box-site-text", { dir: "ltr" });
    nameBox.append(boxName);
    box.append(boxIcon, nameBox);
    return { box, boxIcon, boxName };
  }

  #openSearchBox() {
    const { gURLBar } = this.#window;
    gURLBar.select();
    gURLBar.view.autoOpen({ event: new this.#window.Event("command") });
  }

  #reloadOrStop(event) {
    if (this.#parts.reload.dataset.loading) {
      this.#window.BrowserCommands.stop();
    } else if (event.shiftKey) {
      this.#window.BrowserCommands.reloadSkipCache();
    } else {
      this.#window.BrowserCommands.reload();
    }
  }

  #showReload(isLoading) {
    const { reload } = this.#parts;
    const icon = isLoading ? "stop" : "reload";
    if (isLoading) {
      reload.dataset.loading = "true";
    } else {
      delete reload.dataset.loading;
    }
    reload.firstChild.src = `${ICONS}/${icon}.svg`;
    this.#window.document.l10n.setAttributes(reload, `look-${icon}`);
  }

  #writeName(element, { l10nId, l10nArgs, text }) {
    if (l10nId) {
      this.#window.document.l10n.setAttributes(element, l10nId, l10nArgs);
    } else {
      element.removeAttribute("data-l10n-id");
      element.textContent = text;
    }
  }

  #placeInTab(tab) {
    const { inTab } = this.#parts;
    const label = tab.querySelector(".tab-label-container");
    if (label && inTab.nextElementSibling !== label) {
      label.before(inTab);
    }
  }

  #update() {
    const { gBrowser, document } = this.#window;
    const browser = gBrowser.selectedBrowser;
    const site = siteName(browser);
    const { l10nId, icon } = site;
    const { open, name, favicon, title, strip, tabName, boxName } = this.#parts;
    for (const element of [name, strip, tabName, boxName]) {
      this.#writeName(element, site);
    }
    const securityIcon = isConnectionSecure(browser) ? "lock" : "not-secure";
    this.#parts.icon.src = `${ICONS}/${icon || securityIcon}.svg`;
    this.#parts.boxIcon.src = this.#parts.icon.src;
    favicon.src = gBrowser.selectedTab.image || `${ICONS}/page.svg`;
    title.textContent = icon ? "" : safeTitle(gBrowser.selectedTab.label);
    this.#parts.tabTitle.textContent = title.textContent;
    this.#placeInTab(gBrowser.selectedTab);
    document.l10n.setAttributes(open, "look-open-search");
    this.#showReload(browser.webProgress?.isLoadingDocument ?? false);
    this.#parts.reload.hidden = l10nId === "look-new-tab";
  }
}
