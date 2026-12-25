const NAME_FIRST = "meliodas-name-first";
const RESIZING = "meliodas-resizing";

export class NameRoom {
  #window;
  #island;
  #chip;
  #name;
  #trust;
  #isWaiting = false;

  constructor(window) {
    const { document, MutationObserver, ResizeObserver } = window;
    this.#window = window;
    this.#island = document.getElementById("urlbar-container");
    this.#chip = document.getElementById("meliodas-site");
    this.#name = document.getElementById("meliodas-site-name");
    this.#trust = document.getElementById("trust-icon-container");
    const watcher = new MutationObserver(() => this.#updateSoon());
    watcher.observe(this.#chip, { attributeFilter: [RESIZING] });
    watcher.observe(this.#trust, { attributeFilter: ["class"] });
    watcher.observe(this.#name, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    const sizes = new ResizeObserver(() => this.#update());
    sizes.observe(this.#island);
    sizes.observe(this.#name);
  }

  #updateSoon() {
    if (this.#isWaiting) {
      return;
    }
    this.#isWaiting = true;
    this.#window.requestAnimationFrame(() => {
      this.#isWaiting = false;
      this.#update();
    });
  }

  #update() {
    if (this.#chip.hasAttribute(RESIZING)) {
      return;
    }
    this.#island.removeAttribute(NAME_FIRST);
    if (!this.#trust.classList.contains("insecure")) {
      return;
    }
    const { clientWidth, scrollWidth } = this.#name;
    this.#island.toggleAttribute(NAME_FIRST, scrollWidth > clientWidth);
  }
}
