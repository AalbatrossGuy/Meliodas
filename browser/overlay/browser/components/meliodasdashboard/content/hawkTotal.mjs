import { HAWK } from "chrome://browser/content/meliodasdashboard/sourcePage.mjs";

const { ExtensionStorageIDB } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionStorageIDB.sys.mjs"
);

const STATS_KEY = "requestStats";

async function blockedByHawk() {
  const extension = WebExtensionPolicy.getByID(HAWK.extensionId)?.extension;
  if (!extension) {
    return 0;
  }
  const database = await ExtensionStorageIDB.open(
    ExtensionStorageIDB.getStoragePrincipal(extension)
  );
  const stored = await database.get(STATS_KEY);
  return stored[STATS_KEY]?.blockedCount;
}

function showFooter() {
  document.l10n.setAttributes(
    document.querySelector("footer"),
    "dashboard-footer",
    { tool: HAWK.name }
  );
}

export async function showHawkTotal() {
  showFooter();
  let count = 0;
  try {
    count = await blockedByHawk();
  } catch (error) {
    console.warn("Protection dashboard: Hawk's total is unavailable", error);
  }
  document.getElementById("hawk-total").hidden = !(count > 0);
  if (!(count > 0)) {
    return;
  }
  document.getElementById("hawk-total-count").textContent =
    count.toLocaleString("en-US");
  document.l10n.setAttributes(
    document.getElementById("hawk-total-label"),
    "dashboard-hawk-total",
    { tool: HAWK.name }
  );
}
