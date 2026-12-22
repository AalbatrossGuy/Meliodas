const HTML = "http://www.w3.org/1999/xhtml";

function rowText(row) {
  const labels = [...row.querySelectorAll("label, toolbarbutton")].map(
    part => part.value || part.getAttribute("label") || part.textContent
  );
  return [row.getAttribute("label") ?? "", ...labels].join(" ").toLowerCase();
}

export class MainMenuSearch {
  #view;
  #input;

  constructor(window, view) {
    const { document } = window;
    this.#view = view;
    this.element = document.createElementNS(HTML, "div");
    this.element.id = "meliodas-menu-search";
    const icon = document.createElementNS(HTML, "img");
    icon.src = "chrome://browser/content/meliodaslook/icons/menu-find.svg";
    icon.alt = "";
    this.#input = document.createElementNS(HTML, "input");
    this.#input.id = "meliodas-menu-search-input";
    this.#input.setAttribute("data-l10n-id", "menu-search");
    this.#input.setAttribute("autocomplete", "off");
    this.element.append(icon, this.#input);
    this.#input.addEventListener("input", () => this.#filter());
    this.#input.addEventListener("keydown", event => this.#onKey(event));
    view.addEventListener("keydown", event => this.#onEscape(event), true);
    window.addEventListener("keypress", event => this.#takeTyping(event), true);
  }

  clear() {
    this.#input.value = "";
    this.#filter();
  }

  get #rows() {
    const body = this.element.parentElement;
    return [...body.children].filter(
      row => row.matches(".subviewbutton") && !row.matches("[id$='-more'], [id$='-back']")
    );
  }

  #filter() {
    const words = this.#input.value.trim().toLowerCase();
    this.#view
      .closest("panel")
      ?.setAttribute("ignorekeys", String(Boolean(this.#input.value)));
    this.#view.toggleAttribute("meliodas-filtering", Boolean(words));
    for (const row of this.#rows) {
      row.classList.toggle(
        "meliodas-menu-mismatch",
        Boolean(words) && !rowText(row).includes(words)
      );
    }
  }

  #firstMatch() {
    return this.#rows.find(
      row => !row.hidden && row.getBoundingClientRect().height
    );
  }

  #onKey(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      this.#focusRow(this.#firstMatch());
    } else if (event.key === "Enter" && this.#input.value) {
      event.preventDefault();
      this.#firstMatch()?.doCommand();
      this.#closeAfter(this.#firstMatch());
    }
  }

  #onEscape(event) {
    if (event.key !== "Escape" || !this.#input.value) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.clear();
    this.#input.focus();
  }

  #focusRow(row) {
    row?.setAttribute("tabindex", "-1");
    row?.focus();
  }

  #closeAfter(row) {
    if (row && row.getAttribute("closemenu") !== "none") {
      this.#view.closest("panel").hidePopup();
    }
  }

  #takeTyping(event) {
    const isPrintable =
      event.key.length === 1 && !event.metaKey && !event.ctrlKey;
    if (!isPrintable || event.key === " " || event.target === this.#input) {
      return;
    }
    const isShowing =
      this.#view.closest("panel")?.state === "open" &&
      this.#view.hasAttribute("visible");
    if (!isShowing) {
      return;
    }
    event.preventDefault();
    this.#input.focus();
    this.#input.value += event.key;
    this.#filter();
  }
}
