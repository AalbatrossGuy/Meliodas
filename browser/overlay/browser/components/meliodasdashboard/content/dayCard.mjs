import { BLOCKED_TYPES } from "chrome://browser/content/meliodasdashboard/blockedHistory.mjs";
import { fullDay } from "chrome://browser/content/meliodasdashboard/dateText.mjs";

const SHOWN_COMPANIES = 5;

const byId = id => document.getElementById(id);

function span(className, text = "") {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = text;
  return node;
}

function item(...children) {
  const node = document.createElement("li");
  node.append(...children);
  return node;
}

function typeRow(day, { id }) {
  const name = span("type-name");
  document.l10n.setAttributes(name, `dashboard-type-${id}`);
  const count = span("type-count", day.types[id].toLocaleString("en-US"));
  return item(span(`swatch type-${id}`), name, count);
}

function typeParts(day) {
  return BLOCKED_TYPES.filter(({ id }) => day.types[id]).map(({ id }) => {
    const part = span(`type-part type-${id}`);
    part.style.flexGrow = day.types[id];
    return part;
  });
}

function companyRow([company, count], largest) {
  const name = span("company-name", company);
  if (company === "other") {
    document.l10n.setAttributes(name, "dashboard-other-companies");
  }
  const bar = span("company-bar");
  bar.style.width = `${(100 * count) / largest}%`;
  const track = span("company-track");
  track.append(bar);
  return item(name, track, span("company-count", count.toLocaleString("en-US")));
}

export function showDay(day, companies = {}) {
  byId("day-name").textContent = fullDay(day.date);
  document.l10n.setAttributes(byId("day-total"), "dashboard-day-total", {
    count: day.total,
  });
  byId("type-bar").hidden = !day.total;
  byId("type-bar").replaceChildren(...typeParts(day));
  byId("type-list").replaceChildren(
    ...BLOCKED_TYPES.map(type => typeRow(day, type))
  );
  const rows = Object.entries(companies)
    .sort(([, first], [, second]) => second - first)
    .slice(0, SHOWN_COMPANIES);
  byId("no-companies").hidden = Boolean(rows.length);
  byId("company-list").replaceChildren(
    ...rows.map(row => companyRow(row, rows[0][1]))
  );
}
