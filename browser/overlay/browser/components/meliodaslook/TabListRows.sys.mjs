const HTML = "http://www.w3.org/1999/xhtml";
const ICONS = "chrome://browser/content/meliodaslook/icons";
const CONTAINER_COLOR = "identity-color-";
const CLOSE = "meliodas-tab-list-close";

export function listedTabs(gBrowser) {
  return gBrowser.tabs.filter(tab => !tab.hidden && !tab.closing);
}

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
    const focused = this.#focusedPart();
    const matches = listedTabs(this.#window.gBrowser)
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
    this.#returnFocus(focused);
  }

  #focusedPart() {
    const { activeElement } = this.#window.document;
    const position = this.#positionOf(activeElement);
    return position < 0
      ? null
      : {
          position,
          tab: this.#entries[position].tab,
          isClose: activeElement.classList.contains(CLOSE),
        };
  }

  #returnFocus(focused) {
    if (!focused || !this.#entries.length) {
      return;
    }
    const same = this.#entries.findIndex(({ tab }) => tab === focused.tab);
    const nearest = Math.min(focused.position, this.#entries.length - 1);
    const { element } = this.#entries[same < 0 ? nearest : same];
    const part = focused.isClose ? element.lastChild : element.firstChild;
    part.focus();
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
    const address = tab.linkedBrowser?.currentURI?.displaySpec ?? "";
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
    if (event.target.closest(`.${CLOSE}`)) {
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
    const row = this.#row(tab.image || `${ICONS}/globe.svg`, title);
    row.classList.add(
      ...[...tab.classList].filter(name => name.startsWith(CONTAINER_COLOR))
    );
    const { l10n } = this.#window.document;
    const state = this.#element("span", "meliodas-tab-list-state");
    if (tab.selected) {
      row.setAttribute("current", "true");
      l10n.setAttributes(state, "look-this-tab");
    } else if (tab.soundPlaying) {
      l10n.setAttributes(state, tab.muted ? "look-muted" : "look-playing");
    }
    const close = this.#element("button", CLOSE);
    l10n.setAttributes(close, "look-close-tab");
    row.firstChild.append(state);
    row.append(close);
    return row;
  }

  #webSearchRow(searchText) {
    const title = this.#element("span", "meliodas-tab-list-title");
    this.#window.document.l10n
      .formatValue("look-search-for", { words: searchText })
      .then(text => (title.textContent = text));
    return this.#row(`${ICONS}/search.svg`, title);
  }
}
