import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";
import { PasswordChoice } from "moz-src:///browser/components/meliodastools/PasswordChoice.sys.mjs";
import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";

const NOTIFICATION_ID = "meliodas-handover";

function handoverText(id, details) {
  return noticeText("browser/meliodasHandover.ftl", id, details);
}

function passwordManagerName() {
  return PasswordChoice.isBuiltIn
    ? handoverText("handover-built-in-manager").title
    : BuiltInTools.passwordTool.name;
}

function longDate(time) {
  return new Services.intl.DateTimeFormat(undefined, {
    dateStyle: "long",
  }).format(new Date(time));
}

function button({ id, isPrimary = false, isRare = false, onClick }) {
  return {
    label: handoverText(id).title,
    primary: isPrimary,
    isRare,
    callback: () => {
      onClick();
      return false;
    },
  };
}

async function showBar(browser, text, buttons) {
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  if (box.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  await showNotice(box, {
    id: NOTIFICATION_ID,
    text,
    priority: box.PRIORITY_WARNING_HIGH,
    buttons: buttons.map(button),
  });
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
    const text = handoverText("handover-changed", {
      site,
      date: longDate(registeredAt),
      passwordManager: passwordManagerName(),
    });
    return showBar(browser, text, [
      { id: "handover-keep-paused", isPrimary: true, onClick: keep },
      { id: "handover-trust", onClick: trust },
      { id: "handover-clear-data", isRare: true, onClick: clear },
    ]);
  },

  showEnding(browser, site) {
    return showBar(browser, handoverText("handover-ending", { site }), []);
  },
};
