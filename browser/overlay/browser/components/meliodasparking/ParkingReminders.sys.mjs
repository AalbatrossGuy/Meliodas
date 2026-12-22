import {
  PARKED_TABS_CHANGED,
  ParkedTabs,
} from "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs";
import { ParkingBars } from "moz-src:///browser/components/meliodasparking/ParkingBars.sys.mjs";
import { tomorrowMorning } from "moz-src:///browser/components/meliodasparking/ReminderDates.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const LONGEST_WAIT_MS = 60 * 60 * 1000;

export const ParkingReminders = {
  timer: null,
  shownIds: new Set(),
  openTab: null,
  onChange: null,

  init({ openTab, onChange }) {
    this.openTab = openTab;
    this.onChange = onChange;
    Services.obs.addObserver(this, PARKED_TABS_CHANGED);
  },

  observe() {
    this.check();
  },

  check() {
    lazy.clearTimeout(this.timer);
    const waiting = ParkedTabs.list().filter(({ remindAt }) => remindAt);
    this.closeOutdated(waiting);
    const now = Date.now();
    const win = lazy.BrowserWindowTracker.getTopWindow({ private: false });
    if (win) {
      for (const tab of waiting.filter(({ remindAt }) => remindAt <= now)) {
        this.show(win, tab);
      }
    }
    const upcoming = waiting
      .map(({ remindAt }) => remindAt - now)
      .filter(delay => delay > 0);
    if (upcoming.length) {
      this.timer = lazy.setTimeout(
        () => this.check(),
        Math.min(LONGEST_WAIT_MS, ...upcoming)
      );
    }
  },

  closeOutdated(waiting) {
    const dueIds = new Set(
      waiting
        .filter(({ remindAt }) => remindAt <= Date.now())
        .map(({ id }) => id)
    );
    for (const id of this.shownIds) {
      if (!dueIds.has(id)) {
        this.shownIds.delete(id);
        for (const win of lazy.BrowserWindowTracker.getOrderedWindows()) {
          ParkingBars.closeReminder(win, id);
        }
      }
    }
  },

  show(win, tab) {
    if (this.shownIds.has(tab.id)) {
      return;
    }
    this.shownIds.add(tab.id);
    ParkingBars.showReminder(win, tab, {
      onOpen: chosenWindow => this.openTab(chosenWindow, tab.id),
      onTomorrow: () => this.remindAt(tab.id, tomorrowMorning()),
      onDone: () => this.remindAt(tab.id, 0),
    }).catch(console.error);
  },

  async remindAt(id, time) {
    await ParkedTabs.change(id, { remindAt: time });
    this.onChange();
  },
};
