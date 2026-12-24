import { showNotice } from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { OriginalPhotoSites } from "moz-src:///browser/components/meliodasshelf/OriginalPhotoSites.sys.mjs";

const NOTE_ID = "meliodas-photo-location";
const PAGE_LOADS_KEPT = 1;

const texts = new Localization(["browser/meliodasPhotoLocation.ftl"]);

async function replaceNote(browser, text, buttons, isWarning = false) {
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  const shown = box.getNotificationWithValue(NOTE_ID);
  if (shown) {
    box.removeNotification(shown);
  }
  const priority = isWarning
    ? box.PRIORITY_WARNING_MEDIUM
    : box.PRIORITY_INFO_HIGH;
  const note = await showNotice(box, {
    id: NOTE_ID,
    text,
    priority,
    buttons,
  });
  note.persistence = PAGE_LOADS_KEPT;
}

function button(label, onPress, isRare = false) {
  return {
    label,
    isRare,
    callback: () => {
      onPress().catch(console.error);
      return true;
    },
  };
}

const pagesToldOfUnchecked = new Set();

function uncheckedCountFor(page, count) {
  if (!count || pagesToldOfUnchecked.has(page.innerWindowId)) {
    return 0;
  }
  pagesToldOfUnchecked.add(page.innerWindowId);
  return count;
}

async function textsFor(ids) {
  const [title, detail] = await texts.formatValues(ids);
  return { title, detail };
}

function uncheckedMessage(count) {
  return { id: "photo-location-unchecked", args: { count } };
}

async function offerOriginals(browser, principal, { cleaned, unchecked }) {
  const ids = [{ id: "photo-location-removed", args: { count: cleaned } }];
  if (unchecked) {
    ids.push(uncheckedMessage(unchecked));
  }
  const text = await textsFor(ids);
  const sendOriginals = await texts.formatValue(
    "photo-location-send-originals"
  );
  const canRemember =
    !browser.browsingContext.usePrivateBrowsing &&
    OriginalPhotoSites.canRemember(principal);
  const remember = () => {
    OriginalPhotoSites.add(principal);
    return confirmOriginals(browser, principal, { cleaned, unchecked });
  };
  await replaceNote(
    browser,
    text,
    canRemember ? [button(sendOriginals, remember, true)] : []
  );
}

async function confirmOriginals(browser, principal, counts) {
  const [title, undo] = await texts.formatValues([
    { id: "photo-location-remembered", args: { site: principal.host } },
    "photo-location-undo",
  ]);
  const forget = () => {
    OriginalPhotoSites.remove(principal);
    return offerOriginals(browser, principal, counts);
  };
  await replaceNote(browser, { title }, [button(undo, forget)]);
}

async function show(browser, page, { kept, cleaned, unchecked }) {
  if (kept) {
    const text = await textsFor([
      { id: "photo-location-kept", args: { count: kept } },
    ]);
    await replaceNote(browser, text, [], true);
    return;
  }
  const told = uncheckedCountFor(page, unchecked);
  if (cleaned) {
    await offerOriginals(browser, page.documentPrincipal, {
      cleaned,
      unchecked: told,
    });
    return;
  }
  if (told) {
    await replaceNote(browser, await textsFor([uncheckedMessage(told)]), []);
  }
}

export const PhotoLocationNote = { show };
