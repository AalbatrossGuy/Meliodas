const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const RESOURCE = "browser/meliodasForms.ftl";
const shownByPage = new WeakMap();
let localization = null;

export function formsText(id, details = {}) {
  localization ??= new Localization([RESOURCE], true);
  return localization.formatValueSync(id, details);
}

export function pageOf(browsingContext) {
  return browsingContext.top.currentWindowGlobal;
}

export function wasShown(page, feature) {
  return shownByPage.get(page)?.has(feature) ?? false;
}

export async function showNote(browsingContext, feature, note) {
  const browser = browsingContext.top.embedderElement;
  const page = pageOf(browsingContext);
  const gBrowser = browser?.documentGlobal.gBrowser;
  if (!gBrowser || !page || wasShown(page, feature)) {
    return;
  }
  const shown = shownByPage.get(page) ?? new Set();
  shownByPage.set(page, shown.add(feature));
  const box = gBrowser.getNotificationBox(browser);
  const priority = note.isWarning
    ? box.PRIORITY_WARNING_MEDIUM
    : box.PRIORITY_INFO_MEDIUM;
  const notification = await box.appendNotification(
    `meliodas-forms-${feature}`,
    { label: note.label, priority },
    note.buttons ?? []
  );
  notification.persistence = note.persistence ?? 0;
  if (note.lifetimeMs) {
    lazy.setTimeout(() => notification.close(), note.lifetimeMs);
  }
}
