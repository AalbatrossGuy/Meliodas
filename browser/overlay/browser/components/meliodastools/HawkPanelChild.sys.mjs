import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";
import {
  REQUIRED_SELECTORS,
  SWITCHES,
  decorateUBlock,
} from "moz-src:///browser/components/meliodastools/HawkPanelElements.sys.mjs";
import {
  isSupportedPage,
  summarizeDomains,
} from "moz-src:///browser/components/meliodastools/HawkPanelSummary.sys.mjs";
import {
  createTiles,
  renderDomains,
  renderNumbers,
} from "moz-src:///browser/components/meliodastools/HawkPanelTiles.sys.mjs";

const EXTENSION_ID = "uBlock0@raymondhill.net";
const LARGEST_PANEL_PX = { width: 800, height: 600 };
const STYLESHEET_MARKER = "--meliodas-hawk-panel";

export class HawkPanelChild extends JSWindowActorChild {
  popup = null;
  summary = null;
  showsAllDomains = false;
  finished = Promise.withResolvers();

  handleEvent() {
    const { document } = this.contentWindow;
    if (!this.isStyledPopup(document)) {
      this.finished.resolve(false);
      return;
    }
    const l10n = new Localization(["browser/meliodasHawk.ftl"], true);
    this.translate = (id, args) => l10n.formatValueSync(id, args);
    this.parts = decorateUBlock(document, this.translate);
    this.tiles = createTiles(
      document,
      this.translate,
      BuiltInTools.get(EXTENSION_ID).realName
    );
    document.documentElement.classList.add("meliodas-hawk");
    this.listen(document);
    this.watch(document);
    this.showExpander(false);
    this.showState();
    this.refresh().finally(() => this.finished.resolve(true));
  }

  async receiveMessage() {
    return (await this.finished.promise) ? this.contentSize() : null;
  }

  contentSize() {
    const width = {};
    const height = {};
    this.docShell.docViewer.getContentSize(
      LARGEST_PANEL_PX.width,
      LARGEST_PANEL_PX.height,
      0,
      width,
      height
    );
    return { width: width.value, height: height.value };
  }

  isStyledPopup(document) {
    const root = document.documentElement;
    const marker = this.contentWindow
      .getComputedStyle(root)
      .getPropertyValue(STYLESHEET_MARKER);
    return (
      Boolean(marker) &&
      REQUIRED_SELECTORS.every(selector => document.querySelector(selector))
    );
  }

  listen(document) {
    this.tiles.more.addEventListener("click", () => this.toggleAllControls());
    this.tiles.domains.more.addEventListener("click", () => {
      this.showsAllDomains = !this.showsAllDomains;
      this.showDomains();
    });
    document.addEventListener("visibilitychange", () => this.showState());
  }

  watch(document) {
    const { MutationObserver } = this.contentWindow;
    const stats = new MutationObserver(() => this.refresh());
    stats.observe(document.querySelector("#basicStats"), {
      subtree: true,
      childList: true,
      characterData: true,
    });
    const state = new MutationObserver(() => this.showState());
    state.observe(document.body, { attributeFilter: ["class"] });
    for (const { id } of SWITCHES) {
      state.observe(document.getElementById(id), {
        attributeFilter: ["class", "title"],
      });
    }
  }

  async refresh() {
    const { vAPI } = this.contentWindow.wrappedJSObject;
    const message = { what: "getPopupData", tabId: null };
    const reply = await vAPI?.messaging.send(
      "popupPanel",
      Cu.cloneInto(message, this.contentWindow)
    );
    if (!reply || !this.contentWindow) {
      return;
    }
    this.popup = JSON.parse(JSON.stringify(reply));
    this.summary = summarizeDomains(this.popup.hostnameDict);
    renderNumbers(this.tiles, this.translate, this.popup, this.summary);
    this.showDomains();
    this.showState();
  }

  showDomains() {
    renderDomains(
      this.tiles,
      this.translate,
      this.summary,
      this.showsAllDomains
    );
  }

  showState() {
    const { document } = this.contentWindow;
    this.showPower(document);
    this.showSwitches(document);
    this.showReload(document);
    if (document.body.classList.contains("advancedUser")) {
      this.tiles.domains.element.hidden = true;
      document.documentElement.classList.add("hawk-advanced");
    }
  }

  showPower(document) {
    const { element, title, site } = this.parts.power;
    const isUnsupported = this.popup && !isSupportedPage(this.popup);
    const isOff = document.body.classList.contains("off");
    let l10nId = isOff ? "hawk-state-off" : "hawk-state-on";
    if (isUnsupported) {
      l10nId = "hawk-state-unsupported";
    }
    const { name } = BuiltInTools.get(EXTENSION_ID);
    title.textContent = this.translate(l10nId, { tool: name });
    site.textContent = isUnsupported ? "" : (this.popup?.pageHostname ?? "");
    element.setAttribute("aria-checked", String(!isOff && !isUnsupported));
    element.setAttribute("aria-disabled", String(Boolean(isUnsupported)));
    document.documentElement.classList.toggle(
      "hawk-unsupported",
      Boolean(isUnsupported)
    );
  }

  showSwitches(document) {
    for (const { id, isReversed } of SWITCHES) {
      const element = document.getElementById(id);
      const isBlocking = element.classList.contains("on") !== Boolean(isReversed);
      element.setAttribute("aria-checked", String(isBlocking));
      if (isReversed) {
        this.keepTooltip(element, this.translate("hawk-leftovers-tip"));
      }
    }
  }

  keepTooltip(element, tooltip) {
    if (element.title !== tooltip) {
      element.title = tooltip;
    }
  }

  showReload(document) {
    const { classList } = document.body;
    const { note, announcement } = this.parts.reload;
    const l10nId = classList.contains("off")
      ? "hawk-reload-note-off"
      : "hawk-reload-note";
    note.textContent = this.translate(l10nId);
    const spoken = classList.contains("needReload") ? note.textContent : "";
    if (announcement.textContent !== spoken) {
      announcement.textContent = spoken;
    }
  }

  showExpander(showsAll) {
    this.tiles.more.setAttribute("aria-expanded", String(showsAll));
    this.tiles.more.textContent = this.translate(
      showsAll ? "hawk-show-less" : "hawk-more-controls"
    );
  }

  toggleAllControls() {
    const { document } = this.contentWindow;
    const showsAll = document.documentElement.classList.toggle("hawk-all");
    this.showExpander(showsAll);
    if (showsAll && document.body.classList.contains("advancedUser")) {
      this.openFirewall(document);
    }
  }

  openFirewall(document) {
    const more = document.querySelector("#moreButton");
    for (let section = 0; section < 6; section++) {
      if (document.body.dataset.more.includes("e")) {
        return;
      }
      more.click();
    }
  }
}
