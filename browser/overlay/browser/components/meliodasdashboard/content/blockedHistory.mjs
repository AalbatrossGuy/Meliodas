const { localDay } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasdashboard/LocalDay.sys.mjs"
);

const DAY_MS = 24 * 60 * 60 * 1000;
const SHOWN_WEEKS = 13;
const { nsITrackingDBService } = Ci;

export const BLOCKED_TYPES = [
  { id: "trackers", sources: [nsITrackingDBService.TRACKERS_ID] },
  { id: "cookies", sources: [nsITrackingDBService.TRACKING_COOKIES_ID] },
  {
    id: "fingerprinters",
    sources: [
      nsITrackingDBService.FINGERPRINTERS_ID,
      nsITrackingDBService.SUSPICIOUS_FINGERPRINTERS_ID,
    ],
  },
  { id: "other", sources: [] },
];

export function todayKey() {
  return localDay(Date.now());
}

function dayKey(time) {
  return new Date(time).toISOString().slice(0, 10);
}

function typeOf(sourceId) {
  const type = BLOCKED_TYPES.find(({ sources }) => sources.includes(sourceId));
  return (type ?? BLOCKED_TYPES.at(-1)).id;
}

function emptyDay(date) {
  return {
    date,
    key: dayKey(date),
    total: 0,
    types: Object.fromEntries(BLOCKED_TYPES.map(({ id }) => [id, 0])),
  };
}

function countedDays(rows) {
  const days = new Map();
  for (const row of rows) {
    const key = row.getResultByName("timestamp");
    const count = row.getResultByName("count");
    const day = days.get(key) ?? emptyDay(new Date(key));
    day.total += count;
    day.types[typeOf(row.getResultByName("type"))] += count;
    days.set(key, day);
  }
  return days;
}

function firstShownTime(today) {
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  return today - (daysSinceMonday + (SHOWN_WEEKS - 1) * 7) * DAY_MS;
}

export async function readBlockedHistory() {
  const service = Cc["@mozilla.org/tracking-db-service;1"].getService(
    Ci.nsITrackingDBService
  );
  const counted = countedDays(await service.getEventsByDateRange(0, Date.now()));
  const keys = [...counted.keys()].sort();
  const today = new Date(todayKey());
  const firstDay = new Date(firstShownTime(today));
  const startTime = Math.max(firstDay, new Date(keys[0] ?? today));
  const days = [];
  for (let time = startTime; time <= today; time += DAY_MS) {
    const date = new Date(time);
    days.push(counted.get(dayKey(date)) ?? emptyDay(date));
  }
  return {
    total: [...counted.values()].reduce((sum, { total }) => sum + total, 0),
    since: keys.length ? new Date(keys[0]) : null,
    firstDay,
    days: keys.length ? days : [],
  };
}

function rounded(value) {
  const magnitude = Math.floor(Math.log10(Math.max(value, 1)));
  const step = Math.max(1, 10 ** (magnitude - 1) / 2);
  return Math.round(value / step) * step;
}

export function levelStarts(days) {
  const totals = days
    .map(({ total }) => total)
    .filter(Boolean)
    .sort((first, second) => first - second);
  let previous = 1;
  return [0.25, 0.5, 0.75].map(share => {
    const value = totals[Math.floor(share * totals.length)] ?? 0;
    previous = Math.max(previous + 1, rounded(value));
    return previous;
  });
}

export function levelOf(total, starts) {
  return total ? 1 + starts.filter(start => total >= start).length : 0;
}
