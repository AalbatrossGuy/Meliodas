import { UpdateNews } from "moz-src:///browser/components/meliodasupdate/UpdateNews.sys.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const ICONS = "chrome://browser/content/meliodaslook/icons";

export const TIMES = ["now", "away", "quit"];
export const LATER_TIMES = ["away", "quit"];

const PHASES = {
  available: { icon: "download", action: "download" },
  downloading: { icon: "download", action: "" },
  downloaded: { icon: "file", action: "file" },
};
const PLAN_ICONS = { away: "away", quit: "quit", download: "wait" };

export function updateIcon(name) {
  return `${ICONS}/update-${name}.svg`;
}

export function updateWords() {
  const { update, plan } = UpdateNews;
  if (!update) {
    return null;
  }
  const { phase, version, isSecurity } = update;
  if (phase in PHASES) {
    return { ...PHASES[phase], key: phase, version, isSecurity };
  }
  if (plan) {
    return { icon: PLAN_ICONS[plan], key: `planned-${plan}`, version, isSecurity };
  }
  return {
    icon: isSecurity ? "security" : "ready",
    key: isSecurity ? "security" : "ready",
    version,
    isSecurity,
  };
}

export function createElement(document, tag, className, ...children) {
  const element = document.createElementNS(HTML, tag);
  element.className = className;
  element.append(...children);
  return element;
}

export function createText(document, tag, className, l10nId, l10nArgs) {
  const element = createElement(document, tag, className);
  document.l10n.setAttributes(element, l10nId, l10nArgs);
  return element;
}

export function createIcon(document, name) {
  const image = createElement(document, "img", "");
  image.src = updateIcon(name);
  image.alt = "";
  return image;
}

export function timeRows(document, times, onPick) {
  const rows = times.map(time => {
    const button = createElement(
      document,
      "button",
      `update-time update-time-${time}`,
      createElement(document, "span", "update-time-icon", createIcon(document, time)),
      createElement(
        document,
        "span",
        "update-time-text",
        createText(document, "strong", "", `update-time-${time}`),
        createText(document, "small", "", `update-time-${time}-details`)
      )
    );
    button.type = "button";
    button.addEventListener("click", () => onPick(time));
    return button;
  });
  return createElement(document, "div", "update-times", ...rows);
}
