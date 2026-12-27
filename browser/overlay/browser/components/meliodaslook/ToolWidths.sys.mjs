import { SmoothWidth } from "moz-src:///browser/components/meliodaslook/SmoothWidth.sys.mjs";

const TOOLS =
  ".unified-extensions-item[meliodas-tool] .unified-extensions-item-action-button";
const LONG_COUNT_LENGTH = 3;

function countLength(button) {
  return button.getAttribute("badge")?.length ?? 0;
}

function markCountLength(button) {
  button
    .closest("[meliodas-tool]")
    ?.setAttribute(
      "meliodas-count-length",
      Math.min(countLength(button), LONG_COUNT_LENGTH)
    );
}

export class ToolWidths {
  #window;
  #toolbar;
  #known = new WeakSet();

  constructor(window) {
    this.#window = window;
    this.#toolbar = window.document.getElementById(
      "nav-bar-customization-target"
    );
    new window.MutationObserver(() => this.#followNewTools()).observe(
      this.#toolbar,
      { childList: true }
    );
    this.#followNewTools();
  }

  #followNewTools() {
    for (const button of this.#toolbar.querySelectorAll(TOOLS)) {
      const label = button.querySelector(".toolbarbutton-badge-stack");
      if (label && !this.#known.has(label)) {
        this.#known.add(label);
        new SmoothWidth(label, {
          watched: new Map([[button, { attributeFilter: ["badge"] }]]),
          contentKey: () => countLength(button),
        });
        this.#followCount(button);
      }
    }
  }

  #followCount(button) {
    const observer = new this.#window.MutationObserver(() =>
      markCountLength(button)
    );
    observer.observe(button, { attributeFilter: ["badge"] });
    markCountLength(button);
  }
}
