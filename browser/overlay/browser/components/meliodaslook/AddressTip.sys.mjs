import {
  ADDRESS_KEYBIND_TOPIC,
  addressKeybind,
} from "moz-src:///browser/components/meliodaslook/AddressKeybind.sys.mjs";

export class AddressTip {
  #window;
  #openButton;

  constructor(window, openButton, siteInTab) {
    this.#window = window;
    this.#openButton = openButton;
    const inputBox = window.gURLBar.querySelector(".urlbar-input-box");
    this.#tipOnHover(inputBox, () => !window.gURLBar.focused);
    this.#tipOnHover(siteInTab, () => true);
    Services.obs.addObserver(this, ADDRESS_KEYBIND_TOPIC);
    window.addEventListener(
      "unload",
      () => Services.obs.removeObserver(this, ADDRESS_KEYBIND_TOPIC),
      { once: true }
    );
    this.#write();
  }

  observe(changedWindow) {
    if (changedWindow === this.#window) {
      this.#write();
    }
  }

  #write() {
    const { text } = addressKeybind(this.#window);
    this.#window.document.l10n.setAttributes(
      this.#openButton,
      text ? "look-open-search-keys" : "look-open-search",
      { keys: text }
    );
  }

  #tipOnHover(element, canShow) {
    element.addEventListener("mouseover", () => {
      const name = element.namespaceURI.endsWith("xhtml")
        ? "title"
        : "tooltiptext";
      if (canShow()) {
        element.setAttribute(name, this.#openButton.title);
      } else {
        element.removeAttribute(name);
      }
    });
  }
}
