import { TabListRows } from "moz-src:///browser/components/meliodaslook/TabListRows.sys.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const REFRESH_EVENTS = [
  "TabOpen",
  "TabClose",
  "TabSelect",
  "TabMove",
  "TabAttrModified",
];

export class TabList {
  #window;
  #panel;
  #search;
  #rows;
  #opener;
  #isCycling = false;
  #wasOpenAtPress = false;
  #hadFocus = false;
  #isRefreshing = false;
  #wasTabChosen = false;

  constructor(window) {
    this.#window = window;
    this.#panel = this.#build();
    window.document.getElementById("browser").after(this.#panel);
    this.#panel.addEventListener("keydown", event => this.#onKey(event));
    this.#panel.addEventListener("beforetoggle", event =>
      this.#onBeforeToggle(event)
    );
    this.#panel.addEventListener("toggle", event => this.#onToggle(event));
    this.#search.addEventListener("input", () => this.#refresh());
  }

  get isOpen() {
    return this.#panel.matches(":popover-open");
  }

  notePress() {
    const forget = () => {
      this.#wasOpenAtPress = false;
    };
    this.#wasOpenAtPress = this.isOpen;
    this.#window.addEventListener(
      "mouseup",
      () => this.#window.setTimeout(forget),
      { once: true }
    );
  }

  toggle(opener) {
    const wasOpen = this.#wasOpenAtPress || this.isOpen;
    this.#wasOpenAtPress = false;
    if (wasOpen) {
      this.close();
      return;
    }
    this.open(opener);
    this.#search.focus();
  }

  open(opener) {
    this.#opener = opener;
    this.#search.value = "";
    this.#panel.showPopover();
    this.#refresh();
  }

  close() {
    this.#panel.hidePopover();
  }

  #closeOnChosenTab() {
    this.#wasTabChosen = true;
    this.close();
  }

  cycle(step) {
    if (!this.isOpen) {
      this.#isCycling = true;
      this.open(null);
      this.#rows.markSelectedTab();
    }
    this.#rows.move(step, { wrap: true, focus: false });
  }

  finishCycle() {
    if (!this.#isCycling) {
      return;
    }
    this.#isCycling = false;
    this.#rows.activate();
    this.close();
  }

  handleEvent() {
    if (this.#isRefreshing) {
      return;
    }
    this.#isRefreshing = true;
    this.#window.requestAnimationFrame(() => {
      this.#isRefreshing = false;
      if (this.isOpen) {
        this.#refresh();
      }
    });
  }

  #refresh() {
    this.#rows.show(this.#search.value.trim());
  }

  #onBeforeToggle({ newState }) {
    if (newState === "closed") {
      const focused = this.#window.document.activeElement;
      this.#hadFocus = this.#panel.contains(focused);
    }
  }

  #focusAfterClosing() {
    const wasTabChosen = this.#wasTabChosen;
    this.#wasTabChosen = false;
    if (!this.#hadFocus) {
      return;
    }
    this.#hadFocus = false;
    const target = wasTabChosen ? null : this.#opener;
    (target ?? this.#window.gBrowser.selectedBrowser).focus();
  }

  #onToggle({ newState }) {
    const isOpen = newState === "open";
    const { tabContainer } = this.#window.gBrowser;
    for (const type of REFRESH_EVENTS) {
      if (isOpen) {
        tabContainer.addEventListener(type, this);
      } else {
        tabContainer.removeEventListener(type, this);
      }
    }
    this.#opener?.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      return;
    }
    this.#isCycling = false;
    this.#rows.clear();
    this.#focusAfterClosing();
  }

  #onKey(event) {
    const steps = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: this.#rows.columns,
      ArrowUp: -this.#rows.columns,
    };
    const isTyping = event.target === this.#search;
    const isSideways = event.key === "ArrowRight" || event.key === "ArrowLeft";
    if (event.key === "Enter" && isTyping) {
      this.#rows.activate();
      this.#closeOnChosenTab();
    } else if (event.key in steps && !(isTyping && isSideways)) {
      this.#rows.move(steps[event.key], { wrap: false, focus: true });
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  #element(tag, id) {
    const element = this.#window.document.createElementNS(HTML, tag);
    element.id = id;
    return element;
  }

  #build() {
    const { l10n } = this.#window.document;
    const panel = this.#element("div", "meliodas-tab-list");
    panel.className = "meliodas-glass";
    panel.popover = "auto";
    panel.setAttribute("role", "dialog");
    l10n.setAttributes(panel, "look-tab-list");
    this.#search = this.#element("input", "meliodas-tab-list-search");
    this.#search.type = "search";
    l10n.setAttributes(this.#search, "look-tab-list-search");
    const grid = this.#element("div", "meliodas-tab-list-grid");
    this.#rows = new TabListRows(this.#window, grid, () =>
      this.#closeOnChosenTab()
    );
    const footer = this.#element("div", "meliodas-tab-list-footer");
    for (const hint of ["look-hint-next-tab", "look-hint-new-tab"]) {
      const label = this.#window.document.createElementNS(HTML, "span");
      l10n.setAttributes(label, hint, {
        platform: this.#window.AppConstants.platform,
      });
      footer.append(label);
    }
    panel.append(this.#search, grid, footer);
    return panel;
  }
}
