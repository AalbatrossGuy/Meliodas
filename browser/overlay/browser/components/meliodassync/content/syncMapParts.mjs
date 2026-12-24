const SVG = "http://www.w3.org/2000/svg";
const ART_ROOT = "chrome://browser/content/meliodassync/art/";
const ICON_BOX = 256;
const ART_NAMES = ["server", "laptop", "desktop", "icons"];

const loadedArt = new Map();

export function shape(name, attributes = {}, children = []) {
  const element = document.createElementNS(SVG, name);
  for (const [attribute, value] of Object.entries(attributes)) {
    element.setAttribute(attribute, value);
  }
  element.append(...children);
  return element;
}

async function loadDrawing(name) {
  const response = await fetch(`${ART_ROOT}${name}.svg`);
  const parsed = new DOMParser().parseFromString(
    await response.text(),
    "image/svg+xml"
  );
  loadedArt.set(name, parsed.documentElement);
}

export function loadArt() {
  return Promise.all(ART_NAMES.map(loadDrawing));
}

export function drawing(name) {
  const source = loadedArt.get(name);
  const [, , width, height] = source
    .getAttribute("viewBox")
    .split(" ")
    .map(Number);
  const parts = [...source.children].map(part => document.importNode(part, true));
  const element = shape(
    "g",
    {
      class: `art ${name}`,
      transform: `translate(${-width / 2} ${-height / 2})`,
    },
    parts
  );
  return { element, width, height };
}

export function icon(name, size) {
  const source = loadedArt.get("icons").getElementById(name);
  const scale = size / ICON_BOX;
  const parts = [...source.children].map(part => document.importNode(part, true));
  return shape(
    "g",
    {
      class: `icon icon-${name}`,
      transform: `scale(${scale}) translate(${-ICON_BOX / 2} ${-ICON_BOX / 2})`,
    },
    parts
  );
}

export function label(text, { className = "", x = 0, y, anchor = "middle" }) {
  const element = shape("text", { class: className, x, y, "text-anchor": anchor });
  element.textContent = text;
  return element;
}

export function pointOn(path, share) {
  return path.getPointAtLength(path.getTotalLength() * share);
}
