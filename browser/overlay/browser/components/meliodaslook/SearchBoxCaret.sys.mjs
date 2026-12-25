const CURSOR = ".fake-caret";
const RESTS_AFTER_MS = 10_000;

function blinks() {
  const { caretBlinkCount, caretBlinkTime } = Services.appinfo;
  if (caretBlinkTime <= 0) {
    return { pause: 0, turns: 0 };
  }
  const longest = Math.floor(RESTS_AFTER_MS / caretBlinkTime);
  const wanted = caretBlinkCount < 0 ? longest : caretBlinkCount * 2;
  const turns = Math.min(wanted, longest);
  return { pause: caretBlinkTime, turns: turns - (turns % 2) };
}

export class SearchBoxCaret {
  #window;
  #watcher;
  #box = null;
  #timer = 0;

  constructor(window) {
    this.#window = window;
    this.#watcher = new window.MutationObserver(() => this.#restart());
    window.document.addEventListener("visibilitychange", () =>
      this.#restart()
    );
  }

  follow(box) {
    if (!box || box === this.#box) {
      return;
    }
    this.#box = box;
    this.#watcher.disconnect();
    this.#watcher.observe(box, { attributeFilter: ["disabled", "fakefocus"] });
    this.#restart();
  }

  #restart() {
    this.#window.clearTimeout(this.#timer);
    const cursor = this.#box?.openOrClosedShadowRoot?.querySelector(CURSOR);
    if (!cursor) {
      return;
    }
    cursor.style.animation = "none";
    cursor.style.visibility = "visible";
    const isInUse =
      this.#box.hasAttribute("fakefocus") &&
      !this.#box.hasAttribute("disabled") &&
      !this.#window.document.hidden;
    if (isInUse) {
      const { pause, turns } = blinks();
      this.#blink(cursor, pause, turns);
    }
  }

  #blink(cursor, pause, turns) {
    if (!turns) {
      return;
    }
    this.#timer = this.#window.setTimeout(() => {
      cursor.style.visibility = turns % 2 ? "visible" : "hidden";
      this.#blink(cursor, pause, turns - 1);
    }, pause);
  }
}
