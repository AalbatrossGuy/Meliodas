import { OriginalPhotoSites } from "moz-src:///browser/components/meliodasshelf/OriginalPhotoSites.sys.mjs";

const NOTE_ID = "meliodas-photo-location";
const PAGE_LOADS_KEPT = 1;

const texts = new Localization(["browser/meliodasPhotoLocation.ftl"]);

async function replaceNote(browser, message, buttons, isWarning = false) {
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  const shown = box.getNotificationWithValue(NOTE_ID);
  if (shown) {
    box.removeNotification(shown);
  }
  const priority = isWarning
    ? box.PRIORITY_WARNING_MEDIUM
    : box.PRIORITY_INFO_HIGH;
  const note = await box.appendNotification(
    NOTE_ID,
    { label: message, priority },
    buttons
  );
  note.persistence = PAGE_LOADS_KEPT;
}

function button(label, onPress) {
  return {
    label,
    callback: () => {
      onPress().catch(console.error);
      return true;
    },
  };
}

async function offerOriginals(browser, principal, count) {
  const [message, sendOriginals] = await texts.formatValues([
    { id: "photo-location-removed", args: { count } },
    "photo-location-send-originals",
  ]);
  const canRemember =
    !browser.browsingContext.usePrivateBrowsing &&
    OriginalPhotoSites.canRemember(principal);
  const remember = () => {
    OriginalPhotoSites.add(principal);
    return confirmOriginals(browser, principal, count);
  };
  await replaceNote(
    browser,
    message,
    canRemember ? [button(sendOriginals, remember)] : []
  );
}

async function confirmOriginals(browser, principal, count) {
  const [message, undo] = await texts.formatValues([
    { id: "photo-location-remembered", args: { site: principal.host } },
    "photo-location-undo",
  ]);
  const forget = () => {
    OriginalPhotoSites.remove(principal);
    return offerOriginals(browser, principal, count);
  };
  await replaceNote(browser, message, [button(undo, forget)]);
}

async function warnKept(browser, count) {
  const message = await texts.formatValue("photo-location-kept", { count });
  await replaceNote(browser, message, [], true);
}

export const PhotoLocationNote = { show: offerOriginals, warn: warnKept };
