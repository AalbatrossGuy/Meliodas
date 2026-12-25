import { PLACES } from "chrome://browser/content/meliodassync/places.mjs";
import { whileWorking } from "chrome://browser/content/meliodassync/working.mjs";

const { SyncSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs"
);
const MODULE_ROOT = "moz-src:///browser/components/meliodassync/";
const { SyncPlace } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncPlace.sys.mjs`);
const { FileUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/FileUtils.sys.mjs"
);
const { BrowserWindowTracker } = ChromeUtils.importESModule(
  "resource:///modules/BrowserWindowTracker.sys.mjs"
);

const ICLOUD_FOLDER = ["Library", "Mobile Documents", "com~apple~CloudDocs"];
const SIGN_IN_CANCELLED = "sign-in-cancelled";

const element = id => document.getElementById(id);

function choiceRow(kind) {
  const { title, text } = PLACES[kind];
  const row = document.createElement("label");
  row.className = "place";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "place";
  input.value = kind;
  const words = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = title;
  const note = document.createElement("span");
  note.className = "muted";
  note.textContent = text;
  words.append(name, note);
  row.append(input, words);
  return row;
}

function chosenKind() {
  return element("place-form").elements.place.value;
}

function showFields() {
  const kind = chosenKind();
  for (const fields of document.querySelectorAll("[data-place]")) {
    fields.hidden = fields.dataset.place !== kind;
    fields.disabled = fields.hidden;
  }
}

async function firstFolder() {
  const path = PathUtils.join(
    Services.dirsvc.get("Home", Ci.nsIFile).path,
    ...ICLOUD_FOLDER
  );
  return (await IOUtils.exists(path).catch(() => false))
    ? new FileUtils.File(path)
    : null;
}

async function pickFolder() {
  const picker = Cc["@mozilla.org/filepicker;1"].createInstance(
    Ci.nsIFilePicker
  );
  picker.init(
    window.browsingContext,
    "Folder for synced data",
    Ci.nsIFilePicker.modeGetFolder
  );
  picker.displayDirectory = await firstFolder();
  const answer = await new Promise(resolve => picker.open(resolve));
  return answer === Ci.nsIFilePicker.returnOK ? picker.file.path : "";
}

function fieldText(name) {
  return element("place-form").elements[name].value.trim();
}

const CONNECTIONS = {
  folder: async () => {
    const folder = await pickFolder();
    return folder && [{ folder }];
  },
  webdav: async () => [
    { address: fieldText("address"), username: fieldText("username") },
    fieldText("app-password"),
  ],
  github: async () => [
    { repository: fieldText("repository") },
    fieldText("token"),
  ],
  google: async () => [
    {},
    await SyncPlace.signInToGoogle(BrowserWindowTracker.getTopWindow()),
  ],
};

async function connect() {
  const kind = chosenKind();
  const chosen = await CONNECTIONS[kind]();
  if (!chosen) {
    return false;
  }
  const [details, secret] = chosen;
  await SyncPlace.choose({ kind, ...details }, secret);
  return true;
}

async function renew(secret, onRenewed) {
  const problem = element("renew-problem");
  problem.textContent = "";
  try {
    await SyncPlace.renewSecret(await secret());
  } catch (error) {
    problem.textContent =
      error.message === SIGN_IN_CANCELLED ? "" : error.message;
    return;
  }
  element("renew-secret-form").reset();
  element("renew-secret-form").hidden = true;
  await onRenewed();
}

export function bindRenewal(onRenewed) {
  const form = element("renew-secret-form");
  const button = element("renew-secret-button");
  button.addEventListener("click", () => {
    if (SyncSettings.place.kind !== "google") {
      form.hidden = !form.hidden;
      return;
    }
    const win = BrowserWindowTracker.getTopWindow();
    whileWorking(button, () =>
      renew(() => SyncPlace.signInToGoogle(win), onRenewed)
    );
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    whileWorking(event.submitter, () =>
      renew(() => element("new-secret-input").value.trim(), onRenewed)
    );
  });
}

async function connectAndShow(onConnected) {
  const problem = element("place-problem");
  problem.textContent = "";
  try {
    if (await connect()) {
      element("place-form").reset();
      showFields();
      await onConnected();
    }
  } catch (error) {
    problem.textContent =
      error.message === SIGN_IN_CANCELLED ? "" : error.message;
  }
}

export function buildPlaceChoice(onConnected) {
  const form = element("place-form");
  element("place-list").append(...SyncPlace.available().map(choiceRow));
  form.elements.place.value = "server";
  showFields();
  form.addEventListener("change", showFields);
  form.addEventListener("submit", event => {
    event.preventDefault();
    whileWorking(event.submitter, () => connectAndShow(onConnected));
  });
}
