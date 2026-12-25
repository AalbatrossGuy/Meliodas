const SAME_WIDTH_PX = 1;

export class SmoothWidth {
  #window;
  #element;
  #contentKey;
  #measure;
  #isStill;
  #isWaiting = false;
  #lastKey;
  #lastExtent;
  #animation = null;

  constructor(element, { watched, contentKey, measure, isStill = () => false }) {
    this.#window = element.documentGlobal;
    this.#element = element;
    this.#contentKey = contentKey;
    this.#measure = measure ?? (() => element.getBoundingClientRect().width);
    this.#isStill = isStill;
    this.#lastKey = contentKey();
    new this.#window.ResizeObserver(() => {
      this.#lastExtent = this.#measure();
    }).observe(element);
    const observer = new this.#window.MutationObserver(() => this.#followSoon());
    for (const [node, options] of watched) {
      observer.observe(node, options);
    }
  }

  #followSoon() {
    if (this.#isWaiting) {
      return;
    }
    this.#isWaiting = true;
    this.#window.requestAnimationFrame(() => {
      this.#isWaiting = false;
      this.#follow();
    });
  }

  #follow() {
    const key = this.#contentKey();
    if (key === this.#lastKey) {
      return;
    }
    this.#lastKey = key;
    if (this.#isStill()) {
      this.#stop();
      return;
    }
    const before = this.#lastExtent;
    this.#stop();
    const after = this.#measure();
    const { width } = this.#element.getBoundingClientRect();
    const canMove = before > 0 && width > 0;
    if (canMove && Math.abs(after - before) >= SAME_WIDTH_PX) {
      this.#animate(width + before - after, width);
    }
    this.#lastExtent = this.#measure();
  }

  #animate(from, to) {
    const style = this.#window.getComputedStyle(this.#element);
    const duration = parseFloat(style.getPropertyValue("--meliodas-smooth"));
    if (!duration) {
      return;
    }
    this.#element.toggleAttribute("meliodas-resizing", true);
    this.#animation = this.#element.animate(
      [{ width: `${Math.max(0, from)}px` }, { width: `${to}px` }],
      { duration, easing: style.getPropertyValue("--meliodas-ease") }
    );
    this.#animation.onfinish = () => this.#stop();
  }

  #stop() {
    this.#animation?.cancel();
    this.#animation = null;
    this.#element.toggleAttribute("meliodas-resizing", false);
  }
}
