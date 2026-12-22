const HTML = "http://www.w3.org/1999/xhtml";
const ICONS = "chrome://browser/content/meliodaslook/icons";

export class TabListRows {
  #window;
  #grid;
  #close;
  #entries = [];
  #marked = 0;

  constructor(window, grid, close) {
    this.#window = window;
    this.#grid = grid;
    this.#close = close;
    grid.addEventListener("click", event => this.#onClick(event));
    grid.addEventListener("focusin", event => this.#onFocus(event));
  }

  get columns() {
    const { gridTemplateColumns } = this.#window.getComputedStyle(this.#grid);
    return gridTemplateColumns.split(" ").length;
  }

  show(searchText) {
    const wanted = searchText.toLocaleLowerCase();
    const matches = this.#window.gBrowser.visibleTabs
      .filter(tab => this.#matches(tab, wanted))
      .map(tab => ({ tab, element: this.#tabRow(tab) }));
    if (searchText) {
      matches.push({ searchText, element: this.#webSearchRow(searchText) });
    }
    this.#entries = matches;
    this.#grid.replaceChildren(...matches.map(({ element }) => element));
    this.#mark(Math.min(this.#marked, matches.length - 1));
    if (searchText) {
      this.#mark(0);
    }
  }

  clear() {
    this.#entries = [];
    this.#marked = 0;
    this.#grid.replaceChildren();
  }

  markSelectedTab() {
    const { selectedTab } = this.#window.gBrowser;
    this.#mark(this.#entries.findIndex(({ tab }) => tab === selectedTab));
  }

  move(step, { wrap, focus }) {
    const count = this.#entries.length;
    const target = this.#marked + step;
    if (!wrap && (target < 0 || target >= count)) {
      return;
    }
    this.#mark((target + count) % count);
    if (focus) {
      this.#entries[this.#marked]?.element.firstChild.focus();
    }
  }

  activate() {
    const entry = this.#entries[this.#marked];
    if (entry?.tab) {
      this.#window.gBrowser.selectedTab = entry.tab;
    } else if (entry) {
      this.#window.gURLBar.search(entry.searchText);
    }
  }

  #matches(tab, wanted) {
    const address = tab.linkedBrowser.currentURI.displaySpec;
    return `${tab.label} ${address}`.toLocaleLowerCase().includes(wanted);
  }

  #mark(position) {
    this.#entries[this.#marked]?.element.removeAttribute("marked");
    this.#marked = Math.max(position, 0);
    const element = this.#entries[this.#marked]?.element;
    element?.setAttribute("marked", "true");
    element?.scrollIntoView({ block: "nearest" });
  }

  #onClick(event) {
    const position = this.#positionOf(event.target);
    if (position < 0) {
      return;
    }
    this.#mark(position);
    if (event.target.closest(".meliodas-tab-list-close")) {
      this.#window.gBrowser.removeTab(this.#entries[position].tab, {
        animate: false,
      });
      return;
    }
    this.activate();
    this.#close();
  }

  #onFocus(event) {
    this.#mark(this.#positionOf(event.target));
  }

  #positionOf(target) {
    return this.#entries.findIndex(({ element }) => element.contains(target));
  }

  #element(tag, className) {
    const element = this.#window.document.createElementNS(HTML, tag);
    element.className = className;
    return element;
  }

  #row(icon, title) {
    const row = this.#element("div", "meliodas-tab-list-row");
    const open = this.#element("button", "meliodas-tab-list-open");
    const image = this.#element("img", "");
    image.src = icon;
    image.alt = "";
    open.append(image, title);
    row.append(open);
    return row;
  }

  #tabRow(tab) {
    const title = this.#element("span", "meliodas-tab-list-title");
    title.textContent = tab.label;
    const row = this.#row(tab.image || `${ICONS}/page.svg`, title);
    const { l10n } = this.#window.document;
    const state = this.#element("span", "meliodas-tab-list-state");
    if (tab.selected) {
      row.setAttribute("current", "true");
      l10n.setAttributes(state, "look-this-tab");
    } else if (tab.soundPlaying) {
      l10n.setAttributes(state, tab.muted ? "look-muted" : "look-playing");
    }
    const close = this.#element("button", "meliodas-tab-list-close");
    l10n.setAttributes(close, "look-close-tab");
    row.firstChild.append(state);
    row.append(close);
    return row;
  }

  #webSearchRow(searchText) {
    const title = this.#element("span", "meliodas-tab-list-title");
    this.#window.document.l10n.setAttributes(title, "look-search-for", {
      words: searchText,
    });
    return this.#row(`${ICONS}/search.svg`, title);
  }
}
