import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";

const PASSWORD_MANAGER_ID = "{446900e4-71c2-419f-a6a7-df9c091e268b}";
const NOTIFICATION_ID = "meliodas-handover";

let localization = null;

function handoverText(id, details = {}) {
  localization ??= new Localization(["browser/meliodasHandover.ftl"], true);
  return localization.formatValueSync(id, details);
}

function longDate(time) {
  return new Services.intl.DateTimeFormat(undefined, {
    dateStyle: "long",
  }).format(new Date(time));
}

function button({ id, isPrimary = false, onClick }) {
  return {
    label: handoverText(id),
    primary: isPrimary,
    callback: () => {
      onClick();
      return false;
    },
  };
}

async function showBar(browser, label, buttons) {
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  if (box.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  await box.appendNotification(
    NOTIFICATION_ID,
    { label, priority: box.PRIORITY_WARNING_HIGH },
    buttons.map(button)
  );
}

export const HandoverBar = {
  hide(browser) {
    const box = browser.documentGlobal.gBrowser.readNotificationBox(browser);
    const bar = box?.getNotificationWithValue(NOTIFICATION_ID);
    if (bar) {
      box.removeNotification(bar);
    }
  },

  showPaused(browser, { site, registeredAt }, { keep, trust, clear }) {
    const label = handoverText("handover-changed", {
      site,
      date: longDate(registeredAt),
      passwordManager: BuiltInTools.get(PASSWORD_MANAGER_ID).name,
    });
    return showBar(browser, label, [
      { id: "handover-keep-paused", isPrimary: true, onClick: keep },
      { id: "handover-trust", onClick: trust },
      { id: "handover-clear-data", onClick: clear },
    ]);
  },

  showEnding(browser, site) {
    return showBar(browser, handoverText("handover-ending", { site }), []);
  },
};
