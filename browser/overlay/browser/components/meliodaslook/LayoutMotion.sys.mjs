const MOVING_PARTS = [
  "#nav-bar-customization-target > :not(#urlbar-container)",
  "#urlbar",
  "#meliodas-site-open",
  "#meliodas-reload",
  "#meliodas-tabs",
  "#meliodas-new-tab",
  "#PanelUI-button",
  "#TabsToolbar",
  "#meliodas-tab-site",
  "#browser",
].join(", ");
const FADING_PARTS = "#navigator-toolbox, #sidebar-container";
const SMALLEST_MOVE_PX = 1;

function shownPlaces(parts) {
  const places = new Map();
  for (const part of parts) {
    if (part.checkVisibility({ visibilityProperty: true })) {
      const { left, top, width } = part.getBoundingClientRect();
      if (width) {
        places.set(part, { left, top });
      }
    }
  }
  return places;
}

export class LayoutMotion {
  #window;
  #page;
  #pagePlace;
  #running = [];

  constructor(window) {
    this.#window = window;
    this.#page = window.document.getElementById("tabbrowser-tabbox");
    new window.ResizeObserver(() => this.#rememberPage()).observe(this.#page);
  }

  turnTabs() {
    const from = this.#pagePlace;
    this.#window.requestAnimationFrame(() => {
      const timing = this.#timing();
      this.#stop();
      if (!timing.duration || !from) {
        return;
      }
      const to = this.#page.getBoundingClientRect();
      const { document } = this.#window;
      this.#running = [
        ...this.#moveOrShow(this.#page, from, to, timing),
        ...[...document.querySelectorAll(FADING_PARTS)].map(part =>
          part.animate([{ opacity: 0 }, {}], timing)
        ),
      ];
    });
  }

  play(changeLayout) {
    const timing = this.#timing();
    if (!timing.duration) {
      this.#stop();
      changeLayout();
      return;
    }
    const parts = this.#window.document.querySelectorAll(MOVING_PARTS);
    const before = shownPlaces(parts);
    this.#stop();
    changeLayout();
    const after = shownPlaces(parts);
    this.#running = [...after].flatMap(([part, place]) =>
      this.#moveOrShow(part, before.get(part), place, timing)
    );
    this.#showIslands(timing);
  }

  #rememberPage() {
    const { left, top } = this.#page.getBoundingClientRect();
    this.#pagePlace = { left, top };
  }

  #timing() {
    const { document } = this.#window;
    const style = this.#window.getComputedStyle(document.documentElement);
    return {
      duration: parseFloat(style.getPropertyValue("--meliodas-smooth")) || 0,
      easing: style.getPropertyValue("--meliodas-ease"),
    };
  }

  #moveOrShow(part, from, to, timing) {
    if (!from) {
      return [part.animate([{ opacity: 0 }, {}], timing)];
    }
    const x = from.left - to.left;
    const y = from.top - to.top;
    if (Math.hypot(x, y) < SMALLEST_MOVE_PX) {
      return [];
    }
    const start = { transform: `translate(${x}px, ${y}px)` };
    return [part.animate([start, { transform: "none" }], timing)];
  }

  #showIslands(timing) {
    const { document } = this.#window;
    const clear = { backgroundColor: "transparent", boxShadow: "none" };
    for (const id of ["nav-bar", "urlbar-container", "TabsToolbar"]) {
      const island = document.getElementById(id);
      this.#running.push(island.animate([clear, {}], timing));
    }
    for (const pseudoElement of ["::before", "::after"]) {
      const navBar = document.getElementById("nav-bar");
      this.#running.push(
        navBar.animate([{ opacity: 0 }, {}], { ...timing, pseudoElement })
      );
    }
  }

  #stop() {
    for (const animation of this.#running) {
      animation.cancel();
    }
    this.#running = [];
  }
}
