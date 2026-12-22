import { dayGroups } from "chrome://browser/content/meliodaspages/dayGroups.mjs";

const { PARKED_TABS_CHANGED, ParkedTabs } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs"
);
const { TabParking } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/TabParking.sys.mjs"
);
const { fromInputValue, toInputValue } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/ReminderDates.sys.mjs"
);

const element = id => document.getElementById(id);
const browserWindow = () => window.browsingContext.topChromeWindow;

function dateText(time, options) {
  return new Intl.DateTimeFormat(undefined, options).format(time);
}

async function confirmDelete() {
  const [title, text] = await document.l10n.formatValues([
    "parking-delete-title",
    "parking-delete-text",
  ]);
  const answer = await Services.prompt.asyncConfirm(
    window.browsingContext,
    Services.prompt.MODAL_TYPE_CONTENT,
    title,
    text
  );
  return answer.get("ok");
}

async function openTab(id, button) {
  button.disabled = true;
  document.l10n.setAttributes(button, "parking-opening");
  try {
    await TabParking.open(browserWindow(), id);
  } finally {
    button.disabled = false;
    document.l10n.setAttributes(button, "parking-open");
  }
}

function fillDetails(row, { site, parkedAt, deviceName, note, remindAt }) {
  document.l10n.setAttributes(row.querySelector(".details"), "parking-row", {
    site,
    device: deviceName,
    date: dateText(parkedAt, { dateStyle: "medium" }),
  });
  row.querySelector(".parked-note").textContent = note;
  row.querySelector(".parked-note").title = note;
  row.querySelector(".parked-note").hidden = !note;
  row.querySelector(".note-line").hidden = !note && !remindAt;
  const reminder = row.querySelector(".reminder");
  reminder.hidden = !remindAt;
  if (remindAt) {
    document.l10n.setAttributes(reminder, "parking-row-reminder", {
      date: dateText(remindAt, { dateStyle: "medium", timeStyle: "short" }),
    });
  }
}

function editorFor({ id, note, remindAt }, onSaved) {
  const editor = element("editor-template").content.firstElementChild.cloneNode(true);
  const noteText = editor.querySelector(".note-text");
  const reminderDate = editor.querySelector(".reminder-date");
  noteText.value = note;
  reminderDate.value = toInputValue(remindAt);
  reminderDate.min = toInputValue(Math.min(remindAt || Infinity, Date.now()));
  editor.addEventListener("submit", event => {
    event.preventDefault();
    onSaved();
    TabParking.change(id, {
      note: noteText.value.trim(),
      remindAt: fromInputValue(reminderDate.value),
    }).catch(console.error);
  });
  return editor;
}

function toggleEditor(row, tab) {
  const editButton = row.querySelector(".edit");
  const openEditor = row.querySelector(".editor");
  const close = () => {
    row.querySelector(".editor").remove();
    editButton.setAttribute("aria-expanded", "false");
    editButton.focus();
  };
  if (openEditor) {
    close();
    return;
  }
  const editor = editorFor(tab, close);
  row.append(editor);
  editButton.setAttribute("aria-expanded", "true");
  editor.querySelector(".note-text").focus();
}

function parkedRow(tab) {
  const row = element("parked-template").content.firstElementChild.cloneNode(true);
  row.dataset.id = tab.id;
  row.querySelector(".site-icon").src = `page-icon:${tab.address}`;
  row.querySelector(".title").textContent = tab.title;
  row.querySelector(".title").title = tab.title;
  fillDetails(row, tab);
  row.querySelector(".edit").addEventListener("click", () => toggleEditor(row, tab));
  const openButton = row.querySelector(".open");
  openButton.addEventListener("click", () =>
    openTab(tab.id, openButton).catch(console.error)
  );
  const deleteButton = row.querySelector(".delete");
  deleteButton.addEventListener("click", () =>
    deleteTab(tab.id, deleteButton).catch(console.error)
  );
  return row;
}

async function deleteTab(id, button) {
  const place = placeOf(button);
  if (await confirmDelete()) {
    await TabParking.remove(id);
    restoreFocus(place);
  }
}

function placeOf(button) {
  if (!button) {
    return null;
  }
  const row = button.closest(".row");
  const rows = [...element("parked-list").querySelectorAll(".row")];
  return {
    id: row.dataset.id,
    index: rows.indexOf(row),
    kind: button.classList[0],
  };
}

function restoreFocus(place) {
  if (!place) {
    return;
  }
  const rows = [...element("parked-list").querySelectorAll(".row")];
  const row =
    rows.find(({ dataset }) => dataset.id === place.id) ??
    rows[Math.min(place.index, rows.length - 1)];
  (row?.querySelector(`.${place.kind}`) ?? element("search")).focus();
}

function render() {
  if (document.querySelector(".editor")) {
    return;
  }
  const tabs = ParkedTabs.list(element("search").value);
  const total = ParkedTabs.list().length;
  const place = placeOf(document.activeElement?.closest("#parked-list button"));
  element("parked-list").replaceChildren(
    ...dayGroups(tabs, ({ parkedAt }) => parkedAt, parkedRow)
  );
  restoreFocus(place);
  element("empty").hidden = tabs.length > 0;
  document.l10n.setAttributes(
    element("empty"),
    total ? "parking-no-matches" : "parking-none"
  );
  document.l10n.setAttributes(element("total"), "parking-total", {
    count: total,
  });
}

async function start() {
  await ParkedTabs.init();
  element("search").addEventListener("input", render);
  Services.obs.addObserver(render, PARKED_TABS_CHANGED);
  window.addEventListener("unload", () =>
    Services.obs.removeObserver(render, PARKED_TABS_CHANGED)
  );
  render();
}

start().catch(console.error);
