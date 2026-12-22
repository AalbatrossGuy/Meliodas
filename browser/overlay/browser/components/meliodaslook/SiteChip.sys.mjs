import {
  isConnectionSecure,
  safeTitle,
  siteName,
} from "moz-src:///browser/components/meliodaslook/SiteName.sys.mjs";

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
    window.gBrowser.addProgressListener(this);
    for (const type of ["TabSelect", "TabAttrModified"]) {
      window.gBrowser.tabContainer.addEventListener(type, this);
    }
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.#update();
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
    return { chip, open, favicon, icon, name, title, reload, strip };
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

  #update() {
    const { gBrowser, document } = this.#window;
    const browser = gBrowser.selectedBrowser;
    const { l10nId, l10nArgs, text, icon } = siteName(browser);
    const { open, name, favicon, title } = this.#parts;
    if (l10nId) {
      document.l10n.setAttributes(name, l10nId, l10nArgs);
    } else {
      name.removeAttribute("data-l10n-id");
      name.textContent = text;
    }
    if (l10nId) {
      document.l10n.setAttributes(this.#parts.strip, l10nId, l10nArgs);
    } else {
      this.#parts.strip.removeAttribute("data-l10n-id");
      this.#parts.strip.textContent = text;
    }
    const securityIcon = isConnectionSecure(browser) ? "lock" : "not-secure";
    this.#parts.icon.src = `${ICONS}/${icon || securityIcon}.svg`;
    favicon.src = gBrowser.selectedTab.image || `${ICONS}/page.svg`;
    title.textContent = icon ? "" : safeTitle(gBrowser.selectedTab.label);
    document.l10n.setAttributes(open, "look-open-search");
    this.#showReload(browser.webProgress?.isLoadingDocument ?? false);
    this.#parts.reload.hidden = l10nId === "look-new-tab";
  }
}
