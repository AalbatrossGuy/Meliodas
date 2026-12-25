import { listedTabs } from "moz-src:///browser/components/meliodaslook/TabListRows.sys.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const ICONS = "chrome://browser/content/meliodaslook/icons";

const TAB_COUNT_EVENTS = [
  "TabOpen",
  "TabClose",
  "TabShow",
  "TabHide",
  "SSWindowRestored",
];

export class TabsButton {
  #window;
  #button;
  #count;

  constructor(window, { id, l10nId, icon, onClick }) {
    this.#window = window;
    this.l10nId = l10nId;
    this.#button = this.#build(id, icon);
    this.#button.addEventListener("click", () => onClick(this.#button));
    for (const type of TAB_COUNT_EVENTS) {
      window.addEventListener(type, this);
    }
    this.#update();
  }

  get element() {
    return this.#button;
  }

  handleEvent() {
    this.#update();
  }

  #build(id, icon) {
    const { document } = this.#window;
    const button = document.createElementNS(HTML, "button");
    button.id = id;
    button.className = "meliodas-tool meliodas-tabs-button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    const image = document.createElementNS(HTML, "img");
    image.src = `${ICONS}/${icon}.svg`;
    image.alt = "";
    this.#count = document.createElementNS(HTML, "span");
    button.append(image, this.#count);
    return button;
  }

  #update() {
    const { gBrowser, document } = this.#window;
    const count = listedTabs(gBrowser).length;
    document.l10n.setAttributes(this.#count, this.l10nId, { count });
    document.l10n.setAttributes(this.#button, "look-show-tabs", { count });
  }
}
