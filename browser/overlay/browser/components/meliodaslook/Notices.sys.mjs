const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  fitNotice: "moz-src:///browser/components/meliodaslook/NoticeShape.sys.mjs",
  NoticeWording:
    "moz-src:///browser/components/meliodaslook/NoticeWording.sys.mjs",
});

const ICONS = "chrome://browser/content/meliodaslook/icons";
const localizations = new Map();

export function noticeText(resource, id, details = {}) {
  if (!localizations.has(resource)) {
    localizations.set(resource, new Localization([resource], true));
  }
  const [{ value, attributes }] = localizations
    .get(resource)
    .formatMessagesSync([{ id, args: details }]);
  const detail = attributes?.find(({ name }) => name === "detail");
  return { title: value, detail: detail?.value ?? "" };
}

export function setNoticeText(notice, { title, detail = "", tone = "" }) {
  notice.toggleAttribute("tone", Boolean(tone));
  if (tone) {
    notice.setAttribute("tone", tone);
  }
  notice.toggleAttribute("no-detail", !detail);
  notice.heading = title;
  notice.message = detail;
  notice.updateComplete.then(() => lazy.fitNotice(notice));
}

function rareMenu(document, buttons) {
  const menu = document.createXULElement("menupopup");
  for (const button of buttons) {
    const row = document.createXULElement("menuitem");
    row.setAttribute("label", button.label);
    row.buttonInfo = button;
    menu.append(row);
  }
  return menu;
}

function openMenu(menu, opener, event) {
  menu.openPopup(opener, { position: "after_end", triggerEvent: event });
  return true;
}

export function addRareChoices(notice, buttons) {
  if (!buttons.length) {
    return;
  }
  const { ownerDocument: document } = notice;
  const readyMenu = document.getElementById(buttons[0].popup);
  const menu = readyMenu ?? rareMenu(document, buttons);
  const opener = document.createElement("moz-button");
  opener.className = "notification-button notice-more";
  opener.type = "icon ghost";
  opener.iconSrc = `${ICONS}/notice-more.svg`;
  opener.disabled = notice._clickjackingDelayActive;
  opener.setAttribute("aria-haspopup", "menu");
  document.l10n.setAttributes(opener, "look-more-choices");
  opener.buttonInfo = {
    callback: (_notice, _button, _opener, event) =>
      openMenu(menu, opener, event),
  };
  notice._buttons.push(opener);
  notice.buttonContainer.append(opener);
  if (!readyMenu) {
    notice.buttonContainer.append(menu);
  }
}

export function sortButtons(notice, given) {
  notice.givenButtons = given;
  const buttons = notice.ownWording
    ? lazy.NoticeWording.buttons(notice.ownWording, given, notice)
    : given;
  const { rare = [], usual = [] } = Object.groupBy(buttons, ({ isRare }) =>
    isRare ? "rare" : "usual"
  );
  if (!usual.length && rare.length === 1) {
    return { usual: rare, rare: [] };
  }
  if (usual.length && !usual.some(({ primary }) => primary)) {
    usual[0] = { ...usual[0], primary: true };
  }
  return { usual, rare };
}

export function setNoticeButtons(notice, buttons) {
  notice.buttonContainer.replaceChildren();
  notice.setButtons(buttons);
}

export function rewordNotice(notice, label) {
  const wording = lazy.NoticeWording.find(notice, label);
  if (!wording) {
    return false;
  }
  notice.ownWording = wording;
  notice.messageL10nId = undefined;
  notice.messageL10nArgs = undefined;
  notice.style.setProperty(
    "--notice-icon",
    `url("${ICONS}/notice-${wording.icon}.svg")`
  );
  const text = lazy.NoticeWording.textOf(wording.text, wording.details);
  setNoticeText(notice, { ...text, tone: wording.tone ?? "info" });
  if (notice.givenButtons) {
    setNoticeButtons(notice, notice.givenButtons);
  }
  return true;
}

export async function showNotice(
  box,
  { id, text, priority, buttons = [], eventCallback, isInstant = false }
) {
  const notice = await box.appendNotification(
    id,
    { label: text.title, priority, eventCallback },
    buttons,
    isInstant
  );
  setNoticeText(notice, text);
  return notice;
}
