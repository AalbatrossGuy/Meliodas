export class SearchMotionPlayer {
  #window;
  #animation = null;
  #motion = null;
  #from = 0;
  #to = 0;

  constructor(window) {
    this.#window = window;
  }

  get isMoving() {
    return this.#animation?.playState === "running";
  }

  play(motion, target, onFinish) {
    const from = this.#shownPart(motion) ?? 1 - target;
    const { duration, easing } = this.#timing(motion.element);
    const distance = Math.abs(target - from);
    this.stop();
    if (!duration || !distance) {
      onFinish();
      return;
    }
    this.#motion = motion;
    this.#from = from;
    this.#to = target;
    this.#animation = motion.element.animate(
      [motion.frame(from), motion.frame(target)],
      { duration: duration * distance, easing, fill: "forwards" }
    );
    this.#animation.onfinish = onFinish;
  }

  stop() {
    this.#animation?.cancel();
    this.#animation = null;
    this.#motion = null;
  }

  #shownPart(motion) {
    if (motion !== this.#motion) {
      return null;
    }
    const { progress } = this.#animation.effect.getComputedTiming();
    return this.#from + (this.#to - this.#from) * progress;
  }

  #timing(element) {
    const style = this.#window.getComputedStyle(element);
    if (!style) {
      return { duration: 0, easing: "linear" };
    }
    return {
      duration:
        parseFloat(style.getPropertyValue("--meliodas-address-motion")) || 0,
      easing: style.getPropertyValue("--meliodas-address-ease"),
    };
  }
}
