const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const FILE_NAME = "meliodas-search-counts.json";
const KEPT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_UNANSWERED = 3;

export function dayName(time) {
  return new Date(time).toISOString().slice(0, 10);
}

function isObject(value) {
  return value !== null && typeof value === "object";
}

export const SearchCounts = {
  file: null,
  loading: null,

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      dataPostProcessor: ({
        days,
        unanswered,
        declinedUntil,
        muted,
        lastAsked,
      }) => ({
        days: isObject(days) ? days : {},
        unanswered: isObject(unanswered) ? unanswered : {},
        declinedUntil: isObject(declinedUntil) ? declinedUntil : {},
        muted: Array.isArray(muted) ? muted : [],
        lastAsked: typeof lastAsked === "string" ? lastAsked : "",
      }),
    });
    await this.file.load();
  },

  add(site, signal) {
    const { days } = this.file.data;
    const today = dayName(Date.now());
    if (!days[today]) {
      this.dropOldDays();
    }
    const sites = (days[today] ??= {});
    const counts = Object.hasOwn(sites, site) ? sites[site] : {};
    counts[signal] = (counts[signal] ?? 0) + 1;
    sites[site] = counts;
    this.file.saveSoon();
  },

  dropOldDays() {
    const oldest = dayName(Date.now() - KEPT_DAYS * DAY_MS);
    const { days } = this.file.data;
    for (const day of Object.keys(days).filter(name => name < oldest)) {
      delete days[day];
    }
  },

  signals() {
    return Object.entries(this.file.data.days).flatMap(([day, sites]) =>
      Object.entries(sites).flatMap(([site, counts]) =>
        Object.entries(counts).map(([kind, count]) => ({
          site,
          day,
          kind,
          count,
        }))
      )
    );
  },

  forgetLearned() {
    this.file.data.days = {};
    this.file.saveSoon();
  },

  forgetSite(site) {
    const { days, declinedUntil, muted, unanswered } = this.file.data;
    Object.values(days).forEach(sites => delete sites[site]);
    delete declinedUntil[site];
    delete unanswered[site];
    this.file.data.muted = muted.filter(mutedSite => mutedSite !== site);
    this.file.saveSoon();
  },

  get askedToday() {
    return this.file.data.lastAsked === dayName(Date.now());
  },

  setAsked(site) {
    const { unanswered } = this.file.data;
    this.file.data.lastAsked = dayName(Date.now());
    unanswered[site] = (unanswered[site] ?? 0) + 1;
    this.file.saveSoon();
  },

  setAnswered(site) {
    delete this.file.data.unanswered[site];
    this.file.saveSoon();
  },

  decline(site, days) {
    this.file.data.declinedUntil[site] = Date.now() + days * DAY_MS;
    this.file.saveSoon();
  },

  mute(site) {
    this.file.data.muted.push(site);
    this.file.saveSoon();
  },

  mayAskAbout(site) {
    const { declinedUntil, muted, unanswered } = this.file.data;
    return (
      !muted.includes(site) &&
      (declinedUntil[site] ?? 0) < Date.now() &&
      (unanswered[site] ?? 0) < MAX_UNANSWERED
    );
  },
};
