import { keybindPage } from "chrome://browser/content/meliodaslook/keybindPage.mjs";
import "chrome://browser/content/meliodaslook/keybindRow.mjs";

const STEPS = { ArrowDown: 1, ArrowUp: -1 };

class KeybindList extends HTMLElement {
  #draw = () => {
    const group = this.getAttribute("group");
    const keybinds = keybindPage.shown.filter(
      keybind => keybind.group === group
    );
    this.replaceChildren(
      ...keybinds.map(keybind => {
        const row = document.createElement("keybind-row");
        row.show(keybind);
        return row;
      })
    );
    this.closest("setting-group").toggleAttribute(
      "without-keybinds",
      !keybinds.length
    );
    const next = [...this.children].find(
      row => row.dataset.keybind === keybindPage.nextFocus
    );
    next?.focusKeys();
  };

  connectedCallback() {
    this.setAttribute("role", "list");
    keybindPage.addEventListener("change", this.#draw);
    this.#draw();
  }

  disconnectedCallback() {
    keybindPage.removeEventListener("change", this.#draw);
  }
}
customElements.define("keybind-list", KeybindList);

document.addEventListener("keydown", event => {
  const step = STEPS[event.key];
  if (!step || !event.target.matches?.(".keybind-keys")) {
    return;
  }
  event.preventDefault();
  const buttons = [...document.querySelectorAll(".keybind-keys")].filter(
    button => button.checkVisibility()
  );
  buttons[buttons.indexOf(event.target) + step]?.focus();
});
