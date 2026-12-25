import { SidebarUse } from "moz-src:///browser/components/meliodaslook/SidebarUse.sys.mjs";

const EDGE_WIDTH_PX = 16;
const LEAVE_MARGIN_PX = 24;
const GRACE_MS = 400;
const GRACE_OUTSIDE_WINDOW_MS = 1500;
const POINTER_EVENTS = ["mousemove", "mousedown", "mouseup"];
const RELEASING_EVENTS = ["dragend", "deactivate"];
const OTHER_EVENTS = [
  "focusin",
  "keydown",
  "popuphidden",
  ...RELEASING_EVENTS,
];

export class SidebarPointer {
  #window;
  #slide;
  #use;
  #isOn = false;
  #isOverBar = false;
  #timer = 0;

  constructor(window, slide) {
    this.#window = window;
    this.#slide = slide;
    this.#use = new SidebarUse(window);
    for (const type of [...POINTER_EVENTS, ...OTHER_EVENTS]) {
      window.addEventListener(type, this, { capture: true, passive: true });
    }
    for (const type of ["mouseenter", "mouseleave"]) {
      window.document.documentElement.addEventListener(type, this);
    }
  }

  set isOn(isOn) {
    this.#isOn = isOn;
    this.#isOverBar = false;
    this.#stayOpen();
  }

  get holdsFocus() {
    return this.#use.holds(this.#window.document.activeElement);
  }

  handleEvent(event) {
    if (!this.#isOn) {
      return;
    }
    if (event.type === "mouseleave") {
      this.#onLeavingWindow(event);
    } else if (event.type === "mouseenter" || POINTER_EVENTS.includes(event.type)) {
      this.#onPointer(event);
    } else {
      this.#use.isPressed &&= !RELEASING_EVENTS.includes(event.type);
      this.#closeSoon(GRACE_MS);
    }
  }

  #depth({ clientX }) {
    const { RTL_UI, innerWidth } = this.#window;
    return RTL_UI ? innerWidth - clientX : clientX;
  }

  #onPointer(event) {
    const { buttons } = event;
    this.#use.isPressed = buttons > 0;
    const { isOpen } = this.#slide;
    if (!isOpen && buttons > 0) {
      return;
    }
    const reach = isOpen ? this.#slide.barWidth + LEAVE_MARGIN_PX : EDGE_WIDTH_PX;
    this.#isOverBar = this.#depth(event) <= reach;
    if (this.#isOverBar) {
      this.#stayOpen();
      this.#slide.move(true);
    } else {
      this.#closeSoon(GRACE_MS);
    }
  }

  #onLeavingWindow(event) {
    const { clientY, buttons } = event;
    const depth = this.#depth(event);
    const { innerWidth, innerHeight } = this.#window;
    if (depth <= EDGE_WIDTH_PX && buttons === 0) {
      this.#isOverBar = false;
      this.#stayOpen();
      this.#slide.move(true);
      this.#closeSoon(GRACE_OUTSIDE_WINDOW_MS);
      return;
    }
    const isCoveredByPopup =
      depth < innerWidth && clientY > 0 && clientY < innerHeight;
    if (!isCoveredByPopup) {
      this.#isOverBar = false;
      this.#closeSoon(GRACE_MS);
    }
  }

  #stayOpen() {
    this.#window.clearTimeout(this.#timer);
    this.#timer = 0;
  }

  #closeSoon(delay) {
    if (this.#timer || this.#isOverBar || !this.#slide.isOpen) {
      return;
    }
    this.#timer = this.#window.setTimeout(() => {
      this.#timer = 0;
      if (!this.#use.isInUse) {
        this.#slide.move(false);
      }
    }, delay);
  }
}
