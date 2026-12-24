export class AddressSizes {
  #bar;
  #urlbar;
  #iconsWidth = 0;

  constructor(window) {
    const { document, ResizeObserver } = window;
    this.#urlbar = document.getElementById("urlbar");
    this.#bar = this.#urlbar.parentElement;
    const observer = new ResizeObserver(() => this.#update());
    for (const id of ["back-button", "forward-button", "urlbar"]) {
      observer.observe(document.getElementById(id));
    }
  }

  #update() {
    const { style } = this.#bar;
    const { width: icons } = this.#urlbar.getBoundingClientRect();
    const isOpen = ["focused", "open", "meliodas-closing"].some(name =>
      this.#urlbar.hasAttribute(name)
    );
    if (isOpen || icons === this.#iconsWidth) {
      return;
    }
    this.#iconsWidth = icons;
    style.setProperty("--meliodas-icons", `${icons}px`);
  }
}
