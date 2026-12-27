import { localDay } from "moz-src:///browser/components/meliodasdashboard/LocalDay.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const FILE_NAME = "meliodas-connections.json";
const KEPT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 60 * 1000;

export const BROWSER_OWNER = "browser";
export const CERTIFICATE_CHECK = "certificate-check";
export const OPEN_SITE = "open-site";
export const SAVED_FILE = "saved-file";
export const SITE_ICON = "site-icon";
export const SITE_ICON_CONTAINER = 2_000_000_001;

function emptyTotals() {
  return { requests: 0, bytesSent: 0 };
}

function isObject(value) {
  return value !== null && typeof value === "object";
}

export const ConnectionLog = {
  file: null,
  loading: null,

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      saveDelayMs: SAVE_DELAY_MS,
      dataPostProcessor: ({ days, expected }) => ({
        days: isObject(days) ? days : {},
        expected: Array.isArray(expected) ? expected : [],
      }),
    });
    await this.file.load();
    this.dropOldDays();
  },

  dropOldDays() {
    const oldest = localDay(Date.now() - (KEPT_DAYS - 1) * DAY_MS);
    const { days } = this.file.data;
    for (const day of Object.keys(days)) {
      if (day < oldest) {
        delete days[day];
      }
    }
  },

  add(host, owner, bytesSent) {
    const { days } = this.file.data;
    const today = localDay(Date.now());
    if (!days[today]) {
      this.dropOldDays();
    }
    const owners = (days[today] ??= {});
    const hosts = (owners[owner] ??= {});
    const totals = (hosts[host] ??= emptyTotals());
    totals.requests++;
    totals.bytesSent += bytesSent;
    this.file.saveSoon();
  },

  hosts() {
    const totals = new Map();
    for (const [day, owners] of Object.entries(this.file.data.days)) {
      for (const [owner, hosts] of Object.entries(owners)) {
        for (const [host, { requests, bytesSent }] of Object.entries(hosts)) {
          const key = `${owner} ${host}`;
          const total = totals.get(key) ?? {
            host,
            owner,
            ...emptyTotals(),
            lastDay: "",
          };
          total.requests += requests;
          total.bytesSent += bytesSent;
          total.lastDay = day > total.lastDay ? day : total.lastDay;
          totals.set(key, total);
        }
      }
    }
    return [...totals.values()];
  },

  get firstDay() {
    return Object.keys(this.file.data.days).sort()[0] ?? "";
  },

  isExpected(host) {
    return this.file.data.expected.includes(host);
  },

  setExpected(host) {
    if (!this.isExpected(host)) {
      this.file.data.expected.push(host);
      this.file.saveSoon();
    }
  },

  clear() {
    this.file.data.days = {};
    this.file.saveSoon();
  },
};
