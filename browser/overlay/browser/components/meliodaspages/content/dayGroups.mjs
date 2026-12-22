const DAY_MS = 24 * 60 * 60 * 1000;
const NAMED_DAYS = 7;
const weekdayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function daysAgo(time) {
  const startOfDay = moment => new Date(moment).setHours(0, 0, 0, 0);
  return Math.round((startOfDay(Date.now()) - startOfDay(time)) / DAY_MS);
}

function groupName(time) {
  const age = daysAgo(time);
  if (age <= 0) {
    return "pages-day-today";
  }
  if (age === 1) {
    return "pages-day-yesterday";
  }
  return age < NAMED_DAYS ? weekdayFormat.format(time) : "pages-day-earlier";
}

function groupHeading(name) {
  const heading = document.createElement("h2");
  heading.className = "group";
  if (name.startsWith("pages-day-")) {
    document.l10n.setAttributes(heading, name);
  } else {
    heading.textContent = name;
  }
  return heading;
}

export function rowList(rows) {
  const list = document.createElement("ul");
  list.className = "rows";
  list.append(...rows);
  return list;
}

export function dayGroups(entries, timeOf, rowFor) {
  const groups = Map.groupBy(entries, entry => groupName(timeOf(entry)));
  return [...groups].flatMap(([name, grouped]) => [
    groupHeading(name),
    rowList(grouped.map(rowFor)),
  ]);
}
