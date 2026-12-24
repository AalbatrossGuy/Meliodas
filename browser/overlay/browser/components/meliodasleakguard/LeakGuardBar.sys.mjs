import {
  describeValue,
  LEAK_GUARD_TEXTS,
  leakGuardText,
} from "moz-src:///browser/components/meliodasleakguard/LeakGuardText.sys.mjs";
import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";

const NOTIFICATION_VALUE = "meliodas-leak-guard";
const answeredByPage = new WeakMap();

function isAnswered(browser, company) {
  const page = browser.browsingContext?.currentWindowGlobal;
  const answered = answeredByPage.get(page) ?? new Set();
  if (page) {
    answeredByPage.set(page, answered);
  }
  const wasAnswered = answered.has(company);
  answered.add(company);
  return wasAnswered;
}

export async function askAboutLeak(browser, { company, kind }, allow) {
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  const isOpen = Boolean(box.getNotificationWithValue(NOTIFICATION_VALUE));
  if (isOpen || isAnswered(browser, company)) {
    return;
  }
  await showNotice(box, {
    id: NOTIFICATION_VALUE,
    text: noticeText(LEAK_GUARD_TEXTS, "leak-guard-question", {
      value: describeValue({ kind, scrambled: false }),
      company,
    }),
    priority: box.PRIORITY_WARNING_MEDIUM,
    buttons: [
      {
        label: leakGuardText("leak-guard-keep-blocking"),
        primary: true,
        callback: () => false,
      },
      { label: leakGuardText("leak-guard-allow"), callback: allow },
    ],
  });
}
