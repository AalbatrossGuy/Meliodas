const OPEN_STATES = ["focused", "open"];
const CLOSING = "meliodas-closing";
const CLOSED = { opacity: 0, transform: "translateY(-8px) scale(0.98)" };

export class SearchBoxMotion {
  #window;
  #urlbar;
  #isOpen = false;
  #closing = null;

  constructor(window) {
    this.#window = window;
    this.#urlbar = window.document.getElementById("urlbar");
    new window.MutationObserver(() => this.#follow()).observe(this.#urlbar, {
      attributeFilter: OPEN_STATES,
    });
  }

  #follow() {
    const isOpen = OPEN_STATES.some(name => this.#urlbar.hasAttribute(name));
    if (isOpen === this.#isOpen) {
      return;
    }
    this.#isOpen = isOpen;
    this.#stopClosing();
    if (!isOpen) {
      this.#close();
    }
  }

  #close() {
    const style = this.#window.getComputedStyle(this.#urlbar);
    const duration = parseFloat(style.getPropertyValue("--meliodas-closing"));
    if (!duration) {
      return;
    }
    this.#urlbar.toggleAttribute(CLOSING, true);
    this.#closing = this.#urlbar.animate([{}, CLOSED], {
      duration,
      easing: "ease-in-out",
    });
    this.#closing.onfinish = () => this.#stopClosing();
  }

  #stopClosing() {
    this.#closing?.cancel();
    this.#closing = null;
    this.#urlbar.toggleAttribute(CLOSING, false);
  }
}
