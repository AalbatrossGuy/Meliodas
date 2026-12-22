import { fullDay } from "chrome://browser/content/meliodasdashboard/dateText.mjs";

function cell(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function showDayTable(body, days) {
  const rows = days.toReversed().map(({ date, total }) => {
    const row = document.createElement("tr");
    const name = cell("th", fullDay(date));
    name.scope = "row";
    row.append(name, cell("td", total.toLocaleString("en-US")));
    return row;
  });
  body.replaceChildren(...rows);
}
