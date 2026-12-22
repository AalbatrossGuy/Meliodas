import { localDay } from "moz-src:///browser/components/meliodasdashboard/LocalDay.sys.mjs";
import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  DeferredTask: "resource://gre/modules/DeferredTask.sys.mjs",
});

const FILE_NAME = "meliodas-tracker-companies.json";
const KEPT_DAYS = 13 * 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 60 * 1000;

export const CompanyCounts = {
  file: new EncryptedFile(FILE_NAME),
  loading: null,
  saving: null,
  days: {},

  load() {
    return (this.loading ??= this.readFile());
  },

  async readFile() {
    this.saving = new lazy.DeferredTask(() => this.save(), SAVE_DELAY_MS);
    lazy.AsyncShutdown.profileBeforeChange.addBlocker(
      "Protection dashboard: saving company counts",
      () => this.saving.finalize()
    );
    try {
      const { days } = await this.file.read();
      this.days = days ? JSON.parse(days) : {};
    } catch (error) {
      console.error("Company counts could not be read", error);
    }
    this.dropOldDays();
  },

  save() {
    if (!Object.keys(this.days).length) {
      return this.file.remove();
    }
    return this.file.write({ days: JSON.stringify(this.days) });
  },

  dropDays(isDropped) {
    const dropped = Object.keys(this.days).filter(isDropped);
    for (const day of dropped) {
      delete this.days[day];
    }
    if (dropped.length) {
      this.saveSoon();
    }
  },

  saveSoon() {
    if (!this.saving.isFinalized) {
      this.saving.arm();
    }
  },

  dropOldDays() {
    const oldest = localDay(Date.now() - (KEPT_DAYS - 1) * DAY_MS);
    this.dropDays(day => day < oldest);
  },

  async add(company) {
    await this.load();
    const today = localDay(Date.now());
    if (!this.days[today]) {
      this.dropOldDays();
      this.days[today] = {};
    }
    this.days[today][company] = (this.days[today][company] ?? 0) + 1;
    this.saveSoon();
  },

  async all() {
    await this.load();
    this.dropOldDays();
    return this.days;
  },

  async clearSince(time) {
    await this.load();
    const first = localDay(time);
    this.dropDays(day => day >= first);
    this.saving.disarm();
    await this.save();
  },

  async clearAll() {
    await this.load();
    this.saving.disarm();
    this.days = {};
    await this.file.remove();
  },
};
