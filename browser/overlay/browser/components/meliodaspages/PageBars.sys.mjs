const SAVED_BAR = "meliodas-page-saved";
const GONE_BAR = "meliodas-page-gone";
const BAR_IDS = [SAVED_BAR, GONE_BAR];
const PAGES_ADDRESS = "about:meliodas-pages";
const ARCHIVE_ADDRESS = "https://web.archive.org/web/";

let localization = null;

export function pageText(id, details = {}) {
  localization ??= new Localization(["browser/meliodasPages.ftl"], true);
  return localization.formatValueSync(id, details);
}

function longDate(time) {
  return new Services.intl.DateTimeFormat(undefined, {
    dateStyle: "long",
  }).format(new Date(time));
}

function barsOf(browser) {
  return browser.documentGlobal.gBrowser.getNotificationBox(browser);
}

function closeBars(browser) {
  const box = browser.documentGlobal.gBrowser.readNotificationBox(browser);
  for (const id of BAR_IDS) {
    const bar = box?.getNotificationWithValue(id);
    if (bar) {
      box.removeNotification(bar);
    }
  }
}

function openCopyButton(browser, id) {
  return {
    label: pageText("pages-open-copy"),
    primary: true,
    callback: () => {
      openSavedPages(browser.documentGlobal, id);
    },
  };
}

async function show(browser, barId, label, buttons) {
  closeBars(browser);
  const box = barsOf(browser);
  await box.appendNotification(
    barId,
    { label, priority: box.PRIORITY_INFO_HIGH },
    buttons
  );
}

export function openSavedPages(win, id = "") {
  win.openTrustedLinkIn(id ? `${PAGES_ADDRESS}#${id}` : PAGES_ADDRESS, "tab");
}

export const PageBars = {
  close: closeBars,

  showSaved(browser, id) {
    return show(browser, SAVED_BAR, pageText("pages-saved"), [
      openCopyButton(browser, id),
    ]);
  },

  showProblem(browser, textId) {
    return show(browser, SAVED_BAR, pageText(textId), []);
  },

  showGoneWithCopy(browser, { id, savedAt }) {
    const label = pageText("pages-gone-copy", { date: longDate(savedAt) });
    return show(browser, GONE_BAR, label, [openCopyButton(browser, id)]);
  },

  showGone(browser, address) {
    return show(browser, GONE_BAR, pageText("pages-gone"), [
      {
        label: pageText("pages-check-archive"),
        callback: () => {
          browser.documentGlobal.openWebLinkIn(ARCHIVE_ADDRESS + address, "tab");
        },
      },
    ]);
  },
};
