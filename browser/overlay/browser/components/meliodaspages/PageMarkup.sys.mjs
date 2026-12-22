const DROPPED_ELEMENTS =
  "script, style, link, meta, base, iframe, frame, object, embed, video, audio, source, form, input, button, select, textarea, svg, math, template, noscript";
const KEPT_ATTRIBUTES = [
  "alt",
  "colspan",
  "data-picture",
  "dir",
  "href",
  "lang",
  "rowspan",
  "src",
];

function showHiddenCode(original, copy) {
  const copies = copy.querySelectorAll("*");
  for (const [index, element] of original.querySelectorAll("*").entries()) {
    const samples =
      element.openOrClosedShadowRoot?.querySelectorAll("pre") ?? [];
    for (const sample of samples) {
      const block = copy.createElement("pre");
      block.textContent = sample.textContent;
      copies[index].append(block);
    }
  }
}

export function readerCopy(document) {
  const copy = document.cloneNode(true);
  showHiddenCode(document, copy);
  for (const element of copy.querySelectorAll("pre *, code *")) {
    element.removeAttribute("class");
  }
  return copy;
}

export function removeActiveParts(body) {
  body.querySelectorAll(DROPPED_ELEMENTS).forEach(element => element.remove());
  for (const element of body.querySelectorAll("*")) {
    for (const { name } of [...element.attributes]) {
      if (!KEPT_ATTRIBUTES.includes(name)) {
        element.removeAttribute(name);
      }
    }
    const link = element.getAttribute("href");
    if (link && !/^https?:/i.test(link)) {
      element.removeAttribute("href");
    }
  }
}
