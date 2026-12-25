import { createKeyCaps } from "moz-src:///browser/components/meliodaslook/KeyCapElements.sys.mjs";

const texts = new Localization(["browser/meliodasNewTab.ftl"], true);

export class SearchBoxKeys {
  #document;
  #element;

  constructor(document) {
    this.#document = document;
    this.#element = document.createElement("span");
    this.#element.className = "search-keys";
    this.#element.setAttribute("role", "img");
    this.#element.hidden = true;
  }

  show({ caps, spoken }) {
    this.#element.hidden = !caps.length;
    this.#element.setAttribute(
      "aria-label",
      texts.formatValueSync("new-tab-search-keys", { keys: spoken })
    );
    this.#element.replaceChildren(...createKeyCaps(this.#document, caps));
  }

  place(box) {
    if (box && box.nextElementSibling !== this.#element) {
      box.after(this.#element);
    }
  }
}
