const HTML = "http://www.w3.org/1999/xhtml";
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
