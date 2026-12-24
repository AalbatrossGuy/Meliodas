import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { HistoryReset } from "moz-src:///browser/components/meliodassync/HistoryReset.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
});

const NOTIFICATION_ID = "meliodas-history-cleared";
const CLEARED_EVENTS = ["history-cleared"];

function questionText(id) {
  return noticeText("browser/meliodasSync.ftl", id);
}

async function ask(onClearEverywhere) {
  const win = lazy.BrowserWindowTracker.getTopWindow({ private: false });
  if (!win) {
    return;
  }
  const box = win.gNotificationBox;
  const earlier = box.getNotificationWithValue(NOTIFICATION_ID);
  if (earlier) {
    box.removeNotification(earlier, true);
  }
  await showNotice(box, {
    id: NOTIFICATION_ID,
    text: questionText("sync-history-question"),
    priority: box.PRIORITY_INFO_HIGH,
    buttons: [
      {
        label: questionText("sync-history-clear").title,
        primary: true,
        callback: () => {
          onClearEverywhere();
        },
      },
      { label: questionText("sync-history-keep").title, callback: () => {} },
    ],
  });
}

export const HistoryClearQuestion = {
  listener: null,

  start({ isSyncing, onClearEverywhere }) {
    this.listener = () => {
      const clearedAt = Date.now();
      this.offer(isSyncing, () => {
        HistoryReset.request(clearedAt);
        onClearEverywhere();
      }).catch(console.error);
    };
    PlacesObservers.addListener(CLEARED_EVENTS, this.listener);
  },

  async offer(isSyncing, onClearEverywhere) {
    if (!Services.startup.shuttingDown && (await isSyncing())) {
      await ask(onClearEverywhere);
    }
  },

  stop() {
    PlacesObservers.removeListener(CLEARED_EVENTS, this.listener);
  },
};
