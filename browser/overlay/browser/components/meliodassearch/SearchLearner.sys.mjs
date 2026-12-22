const SKIP_WEIGHT = 0.25;
const MIN_SIGNALS = 7;
const MIN_DAYS = 3;
const MIN_AGREEMENT = 0.85;
const MIN_STAYS_TO_RAISE = 3;

function summarize(signals) {
  const sites = new Map();
  for (const { site, day, kind, count } of signals) {
    const summary = sites.get(site) ?? {
      site,
      exit: 0,
      skip: 0,
      stay: 0,
      reach: 0,
      againstDays: new Set(),
      reachDays: new Set(),
    };
    summary[kind] += count;
    if (kind === "exit" || kind === "skip") {
      summary.againstDays.add(day);
    } else if (kind === "reach") {
      summary.reachDays.add(day);
    }
    sites.set(site, summary);
  }
  return [...sites.values()];
}

function loweringOf({ site, exit, skip, stay, againstDays }) {
  const against = exit + skip * SKIP_WEIGHT;
  const isClear =
    against >= MIN_SIGNALS &&
    againstDays.size >= MIN_DAYS &&
    against / (against + stay) >= MIN_AGREEMENT;
  const reason = exit >= skip * SKIP_WEIGHT ? "exit" : "skip";
  return isClear
    ? { site, level: "lowered", reason, strength: against - stay }
    : null;
}

function raisingOf({ site, exit, stay, reach, reachDays }) {
  const isClear =
    reach >= MIN_SIGNALS &&
    reachDays.size >= MIN_DAYS &&
    stay >= MIN_STAYS_TO_RAISE &&
    stay / (stay + exit) >= MIN_AGREEMENT;
  return isClear
    ? { site, level: "raised", reason: "reach", strength: reach }
    : null;
}

export function proposals(signals) {
  return summarize(signals)
    .map(summary => raisingOf(summary) ?? loweringOf(summary))
    .filter(Boolean)
    .sort((first, second) => second.strength - first.strength);
}
