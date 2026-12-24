const MOVING = "meliodas-moving";
const SHIFT_PX = 14;

export class MenuPageMotion {
  #view;
  #running = [];

  constructor(view) {
    this.#view = view;
  }

  get #frame() {
    return this.#view.closest(".panel-viewcontainer");
  }

  stop() {
    for (const animation of this.#running) {
      animation.cancel();
    }
    this.#running = [];
    this.#view.removeAttribute(MOVING);
  }

  async change(isForward, showRows) {
    const from = this.#frame.getBoundingClientRect().height;
    this.stop();
    showRows();
    const style = this.#view.documentGlobal.getComputedStyle(this.#view);
    const duration = parseFloat(style.getPropertyValue("--meliodas-smooth"));
    if (!duration) {
      return;
    }
    const to = this.#frame.getBoundingClientRect().height;
    const easing = style.getPropertyValue("--meliodas-ease");
    this.#view.setAttribute(MOVING, "true");
    this.#running = [
      this.#frame.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration,
        easing,
      }),
      ...this.#slideRows(isForward, { duration, easing }),
    ];
    const [resize] = this.#running;
    await resize.finished.then(
      () => this.stop(),
      () => {}
    );
  }

  #slideRows(isForward, timing) {
    const isRtl = this.#view.matches(":-moz-locale-dir(rtl)");
    const shift = isForward === isRtl ? -SHIFT_PX : SHIFT_PX;
    const start = { opacity: 0, transform: `translateX(${shift}px)` };
    const rows = this.#view.querySelectorAll(
      ".panel-subview-body > :is(.subviewbutton, toolbarseparator)"
    );
    return [...rows]
      .filter(row => row.checkVisibility())
      .map(row => row.animate([start, {}], timing));
  }
}
