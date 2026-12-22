export const SWITCHES = [
  { id: "no-popups", name: "popups" },
  { id: "no-large-media", name: "media" },
  { id: "no-cosmetic-filtering", name: "leftovers", isReversed: true },
  { id: "no-remote-fonts", name: "fonts" },
  { id: "no-scripting", name: "scripts" },
];

export const REQUIRED_SELECTORS = [
  "#panes",
  "#main",
  "#switch",
  "#basicStats",
  "#basicTools",
  "#extraTools",
  "#gotoZap",
  "#gotoPick",
  "#gotoReport",
  "#basicTools a[href^='logger-ui']",
  "#basicTools a[href^='dashboard']",
  "#refresh",
  "#saveRules",
  "#revertRules",
  "#firewall",
  "#moreButton",
  ...SWITCHES.map(({ id }) => `#${id}`),
];

export function createElement(document, tag, properties = {}, children = []) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(properties)) {
    element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

function icon(document, name) {
  return createElement(document, "span", {
    class: `hawk-icon hawk-icon-${name}`,
    "aria-hidden": "true",
  });
}

function text(document, className, value = "") {
  return createElement(document, "span", { class: className }, [value]);
}

function makeKeyboardButton(element) {
  element.setAttribute("tabindex", "0");
  if (element.localName !== "a") {
    element.setAttribute("role", "button");
  }
  element.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      element.click();
    }
  });
}

function decorate(document, element, iconName, ...parts) {
  element.classList.add("hawk-tile");
  element.append(icon(document, iconName), ...parts);
  makeKeyboardButton(element);
}

function decoratePowerSwitch(document) {
  const title = text(document, "hawk-switch-title");
  const site = text(document, "hawk-switch-site");
  const host = createElement(document, "bdi", { dir: "ltr" });
  site.append(host);
  const labels = createElement(document, "span", { class: "hawk-switch-text" }, [
    title,
    site,
  ]);
  title.id = "hawk-switch-title";
  site.id = "hawk-switch-site";
  const element = document.querySelector("#switch");
  const state = icon(document, "power-state");
  element.append(state, labels, text(document, "hawk-toggle"));
  makeKeyboardButton(element);
  element.setAttribute("role", "switch");
  element.setAttribute("aria-labelledby", `${title.id} ${site.id}`);
  return { element, title, site: host };
}

function decorateHideTiles(document, translate) {
  const tiles = [
    ["#gotoZap", "hide-once"],
    ["#gotoPick", "hide-always"],
  ];
  for (const [selector, name] of tiles) {
    const labels = createElement(document, "span", { class: "hawk-labels" }, [
      text(document, "hawk-label", translate(`hawk-${name}`)),
      text(document, "hawk-detail", translate(`hawk-${name}-detail`)),
    ]);
    decorate(document, document.querySelector(selector), name, labels);
  }
}

function decorateToolTiles(document, translate) {
  const tiles = [
    ["a[href^='logger-ui']", "log"],
    ["#gotoReport", "report"],
    ["a[href^='dashboard']", "settings"],
  ];
  for (const [selector, name] of tiles) {
    const element = document.querySelector(`#basicTools ${selector}`);
    const label = text(document, "hawk-label", translate(`hawk-${name}`));
    decorate(document, element, name, label);
    element.classList.add(`hawk-tool-${name}`);
  }
}

function decorateSwitches(document, translate) {
  const group = document.querySelector("#extraTools");
  group.prepend(text(document, "hawk-heading", translate("hawk-block-title")));
  for (const { id, name } of SWITCHES) {
    const element = document.getElementById(id);
    const spoken = text(document, "hawk-spoken", translate(`hawk-block-${name}`));
    spoken.id = `hawk-block-${name}`;
    element.append(
      icon(document, name),
      text(document, "hawk-label", translate(`hawk-${name}`)),
      spoken
    );
    makeKeyboardButton(element);
    element.setAttribute("role", "switch");
    element.setAttribute("aria-labelledby", spoken.id);
  }
}

function decorateReload(document, translate) {
  const element = document.querySelector("#refresh");
  const note = text(document, "hawk-reload-note");
  const button = createElement(document, "span", { class: "hawk-reload-pill" }, [
    icon(document, "reload"),
    translate("hawk-reload"),
  ]);
  element.append(note, button);
  makeKeyboardButton(element);
  const announcement = createElement(document, "div", {
    class: "hawk-spoken",
    role: "status",
  });
  document.body.append(announcement);
  return { note, announcement };
}

function decorateRuleButtons(document, translate) {
  const buttons = [
    ["#saveRules", "hawk-keep-rules"],
    ["#revertRules", "hawk-undo-rules"],
  ];
  for (const [selector, l10nId] of buttons) {
    const element = document.querySelector(selector);
    element.append(text(document, "hawk-label", translate(l10nId)));
    makeKeyboardButton(element);
  }
}

export function decorateUBlock(document, translate) {
  const power = decoratePowerSwitch(document);
  decorateHideTiles(document, translate);
  decorateToolTiles(document, translate);
  decorateSwitches(document, translate);
  decorateRuleButtons(document, translate);
  return { power, reload: decorateReload(document, translate) };
}
