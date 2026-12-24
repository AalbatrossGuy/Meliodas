const HTML = "http://www.w3.org/1999/xhtml";
const COMMAND_STEPS = {
  ArrowDown: columns => columns,
  ArrowUp: columns => -columns,
  ArrowRight: () => 1,
  ArrowLeft: () => -1,
};
const RETURN_ACTIONS = ["open", "switch", "search"];

export class SearchBox {
  #window;

  constructor(window) {
    this.#window = window;
    window.gURLBar.panel.append(this.#buildFooter());
    window.gURLBar.inputField.tabIndex = -1;
    window.gURLBar.addEventListener("keydown", this, { capture: true });
    window.addEventListener("mousedown", this, { capture: true });
  }

  handleEvent(event) {
    if (event.type === "keydown" && event.key === "Escape") {
      this.#onEscape(event);
    } else if (event.type === "keydown" && event.key in COMMAND_STEPS) {
      this.#moveInCommands(event);
    } else if (event.type === "mousedown") {
      this.#onMouseDown(event);
    }
  }

  #onEscape(event) {
    const { gURLBar } = this.#window;
    event.preventDefault();
    event.stopPropagation();
    if (gURLBar.hasAttribute("usertyping") && gURLBar.value) {
      gURLBar.search("");
      return;
    }
    gURLBar.handleRevert();
    this.#close();
  }

  #moveInCommands(event) {
    const { gURLBar } = this.#window;
    const list = gURLBar.panel.querySelector(".urlbarView-results[actionmode]");
    const { view } = gURLBar;
    const isSideways = ["ArrowLeft", "ArrowRight"].includes(event.key);
    const hasModifier = ["Shift", "Control", "Alt", "Meta"].some(name =>
      event.getModifierState(name)
    );
    if (!list || !view.isOpen || hasModifier || !view.visibleRowCount) {
      return;
    }
    if (isSideways && view.selectedRowIndex < 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const columns = this.#window
      .getComputedStyle(list)
      .gridTemplateColumns.split(" ").length;
    const step = COMMAND_STEPS[event.key](columns);
    const direction = this.#window.RTL_UI && isSideways ? -step : step;
    this.#selectCommand(list, view, direction);
  }

  #selectCommand(list, view, step) {
    const rows = [...list.children].filter(row => row.checkVisibility());
    const isDisabled = row => row?.querySelector('[aria-disabled="true"]');
    let index = view.selectedRowIndex < 0 ? 0 : view.selectedRowIndex + step;
    while (isDisabled(rows[index])) {
      index += step;
    }
    if (index < rows.length) {
      view.selectedRowIndex = Math.max(index, -1);
    }
  }

  #onMouseDown({ target }) {
    const { gURLBar } = this.#window;
    const isInsidePopup = target.closest?.("panel, menupopup, panel-list");
    if (gURLBar.focused && !gURLBar.contains(target) && !isInsidePopup) {
      this.#close();
    }
  }

  #close() {
    const { gURLBar, gBrowser } = this.#window;
    gURLBar.view.close();
    gBrowser.selectedBrowser.focus();
  }

  #buildFooter() {
    const { document } = this.#window;
    const footer = document.createElementNS(HTML, "div");
    footer.id = "meliodas-search-footer";
    footer.append(this.#label("look-hint-commands"));
    for (const action of RETURN_ACTIONS) {
      const label = this.#label(`look-return-${action}`);
      label.dataset.action = action;
      footer.append(label);
    }
    return footer;
  }

  #label(l10nId) {
    const label = this.#window.document.createElementNS(HTML, "span");
    this.#window.document.l10n.setAttributes(label, l10nId);
    return label;
  }
}
