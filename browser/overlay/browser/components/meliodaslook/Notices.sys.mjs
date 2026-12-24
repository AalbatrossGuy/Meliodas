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

export function setNoticeText(notice, { title, detail = "" }) {
  notice.heading = detail ? title : "";
  notice.label = detail || title;
}

function rareChoices(document, buttons) {
  const menu = document.createXULElement("menupopup");
  for (const button of buttons) {
    const row = document.createXULElement("menuitem");
    row.setAttribute("label", button.label);
    row.buttonInfo = button;
    menu.append(row);
  }
  return menu;
}

function addRareChoices(notice, buttons) {
  const { ownerDocument: document } = notice;
  const menu = rareChoices(document, buttons);
  const opener = document.createElement("moz-button");
  opener.className = "notification-button notice-more";
  opener.type = "icon ghost";
  opener.iconSrc = "chrome://browser/content/meliodaslook/icons/menu-more.svg";
  opener.disabled = notice._clickjackingDelayActive;
  opener.setAttribute("aria-haspopup", "menu");
  document.l10n.setAttributes(opener, "look-more-choices");
  opener.buttonInfo = {
    callback: (_notice, _button, _opener, event) => {
      menu.openPopup(opener, { position: "after_end", triggerEvent: event });
      return true;
    },
  };
  notice._buttons.push(opener);
  notice.buttonContainer.append(opener, menu);
}

function splitChoices(buttons) {
  const { rare = [], usual = [] } = Object.groupBy(buttons, ({ isRare }) =>
    isRare ? "rare" : "usual"
  );
  return { rare, usual };
}

export function setNoticeButtons(notice, buttons) {
  const { rare, usual } = splitChoices(buttons);
  notice.buttonContainer.replaceChildren();
  notice.setButtons(usual);
  if (rare.length) {
    addRareChoices(notice, rare);
  }
}

export async function showNotice(
  box,
  { id, text, priority, buttons = [], eventCallback, isInstant = false }
) {
  const { rare, usual } = splitChoices(buttons);
  const notice = await box.appendNotification(
    id,
    { label: text.title, priority, eventCallback },
    usual,
    isInstant
  );
  setNoticeText(notice, text);
  if (rare.length) {
    addRareChoices(notice, rare);
  }
  return notice;
}
