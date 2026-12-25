const HTML = "http://www.w3.org/1999/xhtml";
const ARROW = "chrome://browser/content/meliodaslook/icons/chevron-down.svg";

export class SidebarPeek {
  #button;
  #l10n;

  constructor({ document }, onPress) {
    this.#l10n = document.l10n;
    this.#button = document.createElementNS(HTML, "button");
    this.#button.id = "meliodas-peek";
    this.#button.setAttribute("aria-controls", "sidebar-container");
    const arrow = document.createElementNS(HTML, "img");
    arrow.src = ARROW;
    arrow.alt = "";
    this.#button.append(arrow);
    this.#button.addEventListener("mousedown", event =>
      event.preventDefault()
    );
    this.#button.addEventListener("click", onPress);
    document.getElementById("navigator-toolbox").after(this.#button);
  }

  show(isOpen) {
    this.#button.setAttribute("aria-expanded", isOpen);
    this.#l10n.setAttributes(
      this.#button,
      isOpen ? "look-peek-close" : "look-peek-open"
    );
  }
}
