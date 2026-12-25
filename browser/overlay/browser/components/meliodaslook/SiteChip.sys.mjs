import { FROM_BAR } from "moz-src:///browser/components/meliodaslook/SearchPlaces.sys.mjs";
import {
  isConnectionSecure,
  safeTitle,
  siteName,
} from "moz-src:///browser/components/meliodaslook/SiteName.sys.mjs";
import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddressDrop: "moz-src:///browser/components/meliodaslook/AddressDrop.sys.mjs",
  AddressTip: "moz-src:///browser/components/meliodaslook/AddressTip.sys.mjs",
  isFocusHidden:
    "moz-src:///browser/components/meliodaslook/NewTabFocus.sys.mjs",
  AddressSizes:
    "moz-src:///browser/components/meliodaslook/AddressSizes.sys.mjs",
  NameRoom: "moz-src:///browser/components/meliodaslook/NameRoom.sys.mjs",
  SmoothWidth: "moz-src:///browser/components/meliodaslook/SmoothWidth.sys.mjs",
  TabAddress: "moz-src:///browser/components/meliodaslook/TabAddress.sys.mjs",
});

ChromeUtils.defineLazyGetter(
  lazy,
  "texts",
  () => new Localization(["browser/meliodasLook.ftl"], true)
);

const ADDRESS_STATES = ["pageproxystate", "focused", "open"];
const ICON_STATES = ["class", "hidden"];
const ICON_IDS = ["identity-box", "trust-icon-container"];
const CHIP_CHANGES = {
  attributeFilter: ["hidden"],
  characterData: true,
  childList: true,
  subtree: true,
};
const TAB_CHANGES = [
  "TabSelect",
  "TabAttrModified",
  "TabPinned",
  "TabUnpinned",
  "SplitViewCreated",
  "SplitViewRemoved",
];
const NOT_SECURE_LABEL = "urlbar-trust-icon-notsecure-label";
const LAYOUTS_WITH_RELOAD = new Set(["row", "classic"]);
const LAYOUTS_OPENING_IN_PLACE = new Set(["growing", "classic"]);
const ONLY_ICONS =
  "[meliodas-peek-button='icons'][meliodas-sidebar-state='closed']";
const ICONS = "chrome://browser/content/meliodaslook/icons";

function showImage(image, address) {
  if (image.getAttribute("src") !== address) {
    image.src = address;
  }
}

export class SiteChip {
  #window;
  #parts;
  #layoutWatcher;
  #isUpdating = false;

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
    new lazy.AddressDrop(window);
    new lazy.AddressTip(window, this.#parts.open, this.#parts.inTab);
    window.gBrowser.addProgressListener(this);
    for (const type of TAB_CHANGES) {
      window.gBrowser.tabContainer.addEventListener(type, this);
    }
    this.#layoutWatcher = new window.MutationObserver(() =>
      this.#updateOnce()
    );
    this.#layoutWatcher.observe(window.document.documentElement, {
      attributeFilter: ["meliodas-tabs"],
    });
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.#update();
    this.#smoothWidth();
    new lazy.AddressSizes(window);
    new lazy.NameRoom(window);
  }

  handleEvent(event) {
    const { selectedTab } = this.#window.gBrowser;
    const isAnyTab = event.type !== "TabAttrModified";
    if (isAnyTab || event.target === selectedTab) {
      this.#updateOnce();
    }
  }

  onLocationChange() {
    this.#updateOnce();
  }

  onSecurityChange() {
    this.#updateOnce();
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
      isStill: () => tabLayout() === "row",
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
    this.#layoutWatcher.disconnect();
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
    const warning = this.#element("span", "meliodas-site-warning");
    this.#window.document.l10n.setAttributes(warning, NOT_SECURE_LABEL);
    const nameBox = this.#element("span", "meliodas-site-name");
    const name = this.#element("bdi", "meliodas-site-name-text", { dir: "ltr" });
    const title = this.#element("span", "meliodas-site-title");
    const reload = this.#element("button", "meliodas-reload", {
      className: "meliodas-tool",
    });
    reload.append(this.#element("img", "meliodas-reload-icon", { alt: "" }));
    nameBox.append(name);
    open.append(favicon, icon, warning, nameBox, title);
    open.addEventListener("click", () => this.#openSearchBox());
    open.addEventListener("mousedown", event => this.#openWhileSliding(event));
    reload.addEventListener("click", event => this.#reloadOrStop(event));
    chip.append(open, reload);
    this.#window.document
      .getElementById("trust-icon-container")
      .addEventListener("click", event => this.#openFromOnlyIcon(event), true);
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
    const inTab = this.#window.document.createXULElement("hbox");
    inTab.id = "meliodas-tab-site";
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

  #openWhileSliding(event) {
    if (tabLayout() === "side" && !event.button) {
      event.preventDefault();
      event.stopPropagation();
      this.#openSearchBox();
    }
  }

  #openFromOnlyIcon(event) {
    if (this.#window.document.documentElement.matches(ONLY_ICONS)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.#openSearchBox();
    }
  }

  #openSearchBox() {
    const { gURLBar } = this.#window;
    gURLBar.toggleAttribute(
      FROM_BAR,
      !LAYOUTS_OPENING_IN_PLACE.has(tabLayout())
    );
    gURLBar.select();
    if (lazy.isFocusHidden(this.#window)) {
      return;
    }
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
    showImage(reload.firstChild, `${ICONS}/${icon}.svg`);
    this.#window.document.l10n.setAttributes(reload, `look-${icon}`);
  }

  #writeName(element, { l10nId, l10nArgs, text }) {
    if (l10nId && !l10nArgs) {
      this.#window.document.l10n.setAttributes(element, l10nId);
    } else {
      element.removeAttribute("data-l10n-id");
      element.textContent =
        text ?? lazy.texts.formatValueSync(l10nId, l10nArgs);
    }
  }

  #placeInTab(tab) {
    const { inTab } = this.#parts;
    const label = tab.querySelector(".tab-label-container");
    if (label && inTab.nextElementSibling !== label) {
      label.before(inTab);
    }
  }

  #showSiteIcon(browser, ownIcon) {
    const { chip, icon } = this.#parts;
    const { image } = this.#window.gBrowser.selectedTab;
    const isInsecure = !ownIcon && !isConnectionSecure(browser);
    const securityIcon = isInsecure ? "not-secure" : "lock";
    const isOwnPage = ownIcon === "page" && Boolean(image?.startsWith("chrome:"));
    chip.toggleAttribute("meliodas-insecure", isInsecure);
    chip.toggleAttribute("meliodas-own-page", isOwnPage);
    const own = `${ICONS}/${ownIcon || securityIcon}.svg`;
    showImage(icon, isOwnPage ? image : own);
  }

  #showEmpty(isEmpty) {
    const { chip, reload } = this.#parts;
    const layout = tabLayout();
    chip.toggleAttribute("meliodas-empty", isEmpty);
    reload.hidden = isEmpty && !LAYOUTS_WITH_RELOAD.has(layout);
    reload.disabled = isEmpty && layout === "row";
  }

  #updateOnce() {
    if (this.#isUpdating) {
      return;
    }
    this.#isUpdating = true;
    this.#window.queueMicrotask(() => {
      this.#isUpdating = false;
      if (this.#window.gBrowser) {
        this.#update();
      }
    });
  }

  #update() {
    const { selectedBrowser: browser, selectedTab } = this.#window.gBrowser;
    const site = siteName(browser);
    const { l10nId, icon } = site;
    const { name, favicon, title, strip, tabName, boxName } = this.#parts;
    for (const element of [name, strip, tabName, boxName]) {
      this.#writeName(element, site);
    }
    this.#showSiteIcon(browser, icon);
    showImage(this.#parts.boxIcon, this.#parts.icon.src);
    showImage(favicon, selectedTab.image || `${ICONS}/globe.svg`);
    title.textContent = icon ? "" : safeTitle(selectedTab.label);
    this.#parts.tabTitle.textContent = title.textContent;
    this.#placeInTab(selectedTab);
    this.#parts.chip.toggleAttribute(
      "meliodas-tab-has-no-room",
      selectedTab.pinned || Boolean(selectedTab.splitview)
    );
    this.#showReload(selectedTab.hasAttribute("busy"));
    this.#showEmpty(l10nId === "look-new-tab");
  }
}
