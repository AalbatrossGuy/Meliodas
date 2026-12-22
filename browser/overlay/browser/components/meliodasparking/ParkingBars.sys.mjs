const PARKED_ADDRESS = "about:meliodas-parked";
const SYNC_ADDRESS = "about:meliodas-sync";
const BAR_ID = "meliodas-parking";
const REMINDER_PREFIX = "meliodas-parking-reminder-";

let localization = null;

export function parkingText(id, details = {}) {
  localization ??= new Localization(["browser/meliodasParking.ftl"], true);
  return localization.formatValueSync(id, details);
}

export function openParkedTabs(win) {
  win.switchToTabHavingURI(PARKED_ADDRESS, true);
}

async function show(win, label, buttons, isProblem = false) {
  const box = win.gBrowser.getNotificationBox();
  const earlier = box.getNotificationWithValue(BAR_ID);
  if (earlier) {
    box.removeNotification(earlier);
  }
  const priority = isProblem ? box.PRIORITY_WARNING_HIGH : box.PRIORITY_INFO_HIGH;
  await box.appendNotification(BAR_ID, { label, priority }, buttons);
}

export const ParkingBars = {
  showParked(win) {
    return show(win, parkingText("parking-parked"), [
      {
        label: parkingText("parking-show-list"),
        callback: () => {
          openParkedTabs(win);
        },
      },
    ]);
  },

  showNeedsSync(win) {
    return show(
      win,
      parkingText("parking-needs-sync"),
      [
        {
          label: parkingText("parking-open-sync"),
          primary: true,
          callback: () => {
            win.openTrustedLinkIn(SYNC_ADDRESS, "tab");
          },
        },
      ],
      true
    );
  },

  showProblem(win, textId) {
    return show(win, parkingText(textId), [], true);
  },

  async showReminder(win, { id, title, note }, { onOpen, onTomorrow, onDone }) {
    const box = win.gNotificationBox;
    const value = REMINDER_PREFIX + id;
    if (box.getNotificationWithValue(value)) {
      return;
    }
    const label = parkingText("parking-reminder", {
      title,
      note,
      hasNote: note ? "yes" : "no",
    });
    await box.appendNotification(
      value,
      {
        label,
        priority: box.PRIORITY_INFO_HIGH,
        eventCallback: event => {
          if (event === "dismissed") {
            onDone();
          }
        },
      },
      [
        {
          label: parkingText("parking-open"),
          primary: true,
          callback: () => {
            onOpen(win);
          },
        },
        {
          label: parkingText("parking-tomorrow"),
          callback: () => {
            onTomorrow();
          },
        },
      ]
    );
  },

  closeReminder(win, id) {
    const box = win.gNotificationBox;
    const bar = box.getNotificationWithValue(REMINDER_PREFIX + id);
    if (bar) {
      box.removeNotification(bar);
    }
  },
};
