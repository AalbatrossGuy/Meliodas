import {
  dayKey,
  levelStarts,
  readBlockedHistory,
} from "chrome://browser/content/meliodasdashboard/blockedHistory.mjs";
import { Calendar } from "chrome://browser/content/meliodasdashboard/calendar.mjs";
import { dayAndMonth } from "chrome://browser/content/meliodasdashboard/dateText.mjs";
import { showDay } from "chrome://browser/content/meliodasdashboard/dayCard.mjs";
import { showDayTable } from "chrome://browser/content/meliodasdashboard/dayTable.mjs";
import { showHawkTotal } from "chrome://browser/content/meliodasdashboard/hawkTotal.mjs";
import {
  showPageBand,
  watchSync,
} from "chrome://browser/content/meliodasdashboard/pageBand.mjs";

const { CompanyCounts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasdashboard/CompanyCounts.sys.mjs"
);

const byId = id => document.getElementById(id);
const openedOn = dayKey(Date.now());

function rangeItem(level, range, args) {
  const item = document.createElement("li");
  const swatch = document.createElement("span");
  swatch.className = `swatch level-${level}`;
  const text = document.createElement("span");
  document.l10n.setAttributes(text, `dashboard-range-${range}`, args);
  item.append(swatch, text);
  return item;
}

function middleRange(level, from, next) {
  const to = next - 1;
  return rangeItem(level, to === from ? "single" : "between", { from, to });
}

function showLegend([second, third, fourth]) {
  byId("legend").replaceChildren(
    rangeItem(1, "under", { to: second }),
    middleRange(2, second, third),
    middleRange(3, third, fourth),
    rangeItem(4, "over", { from: fourth })
  );
}

function showHeadline({ total, since }) {
  byId("counting-starts").hidden = Boolean(since);
  document.l10n.setAttributes(
    byId("headline"),
    since ? "dashboard-headline" : "dashboard-nothing-yet",
    since ? { count: total, since: dayAndMonth(since) } : {}
  );
}

async function showHistory() {
  const history = await readBlockedHistory();
  const companies = await CompanyCounts.all();
  showHeadline(history);
  if (!history.days.length) {
    return;
  }
  const starts = levelStarts(history.days);
  showLegend(starts);
  byId("calendar-part").hidden = false;
  byId("day-card").hidden = false;
  const calendar = new Calendar(byId("calendar"), byId("day-tip"), day =>
    showDay(day, companies[day.key])
  );
  await calendar.render(history, starts);
  showDayTable(byId("table-days"), history.days);
  const scroller = byId("calendar-scroll");
  scroller.scrollLeft = scroller.scrollWidth;
}

function refresh() {
  if (document.hidden) {
    return;
  }
  if (dayKey(Date.now()) !== openedOn) {
    location.reload();
    return;
  }
  showPageBand();
}

showPageBand();
watchSync();
showHawkTotal();
showHistory().catch(console.error);
document.addEventListener("visibilitychange", refresh);
