import {
  create,
  text,
} from "chrome://browser/content/meliodastransparency/factRows.mjs";

const COLUMNS = ["feature", "firefox", "meliodas"];
const GROUPS = {
  off: ["usage", "crashes", "sponsors", "ai"],
  changed: ["tracking", "privacy-signal", "pdf-scripts", "sync"],
  added: ["blocker", "passwords", "forms", "connections"],
};

function tableRow(feature) {
  const name = text("th", "", `transparency-compare-${feature}`);
  name.scope = "row";
  const firefox = text("td", "", `transparency-compare-${feature}-firefox`);
  const meliodas = text("td", "", `transparency-compare-${feature}-meliodas`);
  return create("tr", "", name, firefox, meliodas);
}

function table(group, features) {
  const headings = COLUMNS.map(column => {
    const heading = text("th", "", `transparency-column-${column}`);
    heading.scope = "col";
    return heading;
  });
  const element = create(
    "table",
    "transparency-table",
    create("thead", "", create("tr", "", ...headings)),
    create("tbody", "", ...features.map(tableRow))
  );
  element.dataset.group = group;
  return element;
}

export function comparison() {
  const tables = Object.entries(GROUPS).map(([group, features]) =>
    table(group, features)
  );
  const choices = create("div", "transparency-choices");
  choices.role = "group";
  document.l10n.setAttributes(choices, "transparency-compare-choices");
  const buttons = Object.keys(GROUPS).map(group => {
    const button = text("button", "", `transparency-group-${group}`);
    button.type = "button";
    button.addEventListener("click", () => show(group));
    button.dataset.group = group;
    return button;
  });
  function show(shown) {
    for (const button of buttons) {
      button.ariaPressed = button.dataset.group === shown;
    }
    for (const part of tables) {
      part.hidden = part.dataset.group !== shown;
    }
  }
  choices.append(...buttons);
  show("off");
  return [
    choices,
    ...tables,
    text("p", "transparency-note", "transparency-compare-same"),
  ];
}
