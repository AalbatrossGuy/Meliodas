const STATE = "meliodas-sidebar-state";
const BAR_WIDTH = "--meliodas-bar-width";
const OPEN_STATES = ["opening", "open"];
const RESTING_STATES = ["open", "closed"];
const LONGEST_MOVE_MS = 1000;

export class SidebarSlide {
  #window;
  #root;
  #bar;
  #onChange;
  #moves = 0;

  constructor(window, onChange) {
    this.#window = window;
    this.#root = window.document.documentElement;
    this.#bar = window.document.getElementById("sidebar-container");
    this.#onChange = onChange;
  }

  get #state() {
    return this.#root.getAttribute(STATE);
  }

  set #state(state) {
    this.#root.setAttribute(STATE, state);
  }

  get isUsed() {
    return this.#root.hasAttribute(STATE);
  }

  get isOpen() {
    return OPEN_STATES.includes(this.#state);
  }

  get isClosed() {
    return this.isUsed && !this.isOpen;
  }

  get #hasWidth() {
    return Boolean(this.#root.style.getPropertyValue(BAR_WIDTH));
  }

  get barWidth() {
    return this.#bar.getBoundingClientRect().width;
  }

  measure() {
    this.#root.style.setProperty(BAR_WIDTH, `${this.barWidth}px`);
  }

  stopUsing() {
    this.#moves++;
    this.#root.removeAttribute(STATE);
  }

  rest(isOpen) {
    this.#moves++;
    this.#root.style.removeProperty(BAR_WIDTH);
    this.#state = isOpen ? "open" : "closed";
    this.#onChange();
  }

  async move(isOpen) {
    if (!this.isUsed || isOpen === this.isOpen) {
      return;
    }
    if (RESTING_STATES.includes(this.#state)) {
      this.#prepare();
    }
    this.#state = isOpen ? "opening" : "closing";
    this.#onChange();
    const move = ++this.#moves;
    await this.#motionEnd();
    if (move === this.#moves) {
      this.#state = isOpen ? "open" : "closed";
    }
  }

  #motionEnd() {
    const motions = this.#bar.getAnimations().map(({ finished }) => finished);
    return new Promise(resolve => {
      const timer = this.#window.setTimeout(resolve, LONGEST_MOVE_MS);
      Promise.allSettled(motions).then(() => {
        this.#window.clearTimeout(timer);
        resolve();
      });
    });
  }

  #prepare() {
    if (this.#state === "open") {
      this.measure();
      this.#state = "lifted";
    } else if (this.#hasWidth) {
      return;
    } else {
      this.#state = "lifted";
      this.measure();
      this.#state = "closed";
    }
    this.#window.getComputedStyle(this.#bar).translate;
  }
}
