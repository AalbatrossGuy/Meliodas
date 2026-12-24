import { SmoothWidth } from "moz-src:///browser/components/meliodaslook/SmoothWidth.sys.mjs";

const TOOLS =
  ".unified-extensions-item[meliodas-tool] .unified-extensions-item-action-button";

export class ToolWidths {
  #toolbar;
  #known = new WeakSet();

  constructor(window) {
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
          contentKey: () => button.getAttribute("badge")?.length ?? 0,
        });
      }
    }
  }
}
