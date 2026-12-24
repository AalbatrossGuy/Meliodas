import { followChanges } from "./changes.mjs";
import { LibraryCollection } from "./library.mjs";
import {
  accountSubject,
  fetchFromSync,
  finishSignIn,
  startSignIn,
} from "./session.mjs";
import { forget, remember, rememberedCiphers, unlock } from "./vault.mjs";
import { renderView } from "./views.mjs";

const COLLECTIONS = ["tabs", "bookmarks", "history"];
const NOT_ALLOWED = "This account is not allowed to use this sync server.";
const SCREENS = ["sign-in-button", "unlock-form", "library"];

const UNLOCK_PROBLEMS = {
  "sync-server-403": NOT_ALLOWED,
  "sync-server-404": "Set up sync in Meliodas on your computer first.",
};

const element = id => document.getElementById(id);

let library = null;
let currentView = "tabs";
let liveUpdates = null;

function show(screen, status) {
  for (const id of SCREENS) {
    element(id).hidden = id !== screen;
  }
  element("lock-button").hidden = screen !== "library";
  element("status-line").textContent = status;
}

function render() {
  if (!library) {
    return;
  }
  renderView(
    element("results"),
    currentView,
    library.get(currentView).records,
    element("filter-input").value
  );
}

async function refresh(collections) {
  await Promise.all(
    collections
      .filter(collection => library?.has(collection))
      .map(collection => library.get(collection).pull())
  );
  render();
}

function showSignedOut() {
  liveUpdates?.abort();
  library = null;
  element("results").replaceChildren();
  show("sign-in-button", "Sign in to see your synced tabs, bookmarks and history.");
}

function showRefused() {
  showSignedOut();
  element("status-line").textContent = NOT_ALLOWED;
}

function countIn(pickSize) {
  return [...library.values()].reduce(
    (total, collection) => total + pickSize(collection),
    0
  );
}

async function askForKeyAgain() {
  await forget();
  liveUpdates.abort();
  library = null;
  element("results").replaceChildren();
  show("unlock-form", "This key does not open your data. Enter your recovery key.");
}

async function showLibraryState() {
  await refresh(COLLECTIONS);
  const unreadable = countIn(collection => collection.unreadableIds.size);
  const readable = countIn(collection => collection.records.size);
  if (unreadable && !readable) {
    await askForKeyAgain();
    return;
  }
  element("status-line").textContent = unreadable
    ? `Up to date. ${unreadable} items cannot be read with this key.`
    : "Up to date";
}

function startLiveUpdates() {
  liveUpdates?.abort();
  liveUpdates = new AbortController();
  followChanges(liveUpdates.signal, {
    onOpen: showLibraryState,
    onChange: collection => refresh([collection]).catch(() => null),
    onSignedOut: showSignedOut,
    onRefused: showRefused,
  });
}

function openLibrary(ciphers) {
  library = new Map(
    ciphers.map(cipher => [cipher.collection, new LibraryCollection(cipher)])
  );
  show("library", "Loading your library");
  startLiveUpdates();
}

async function submitRecoveryKey(event) {
  event.preventDefault();
  const input = element("recovery-key-input");
  try {
    const bundle = await (await fetchFromSync("keys")).json();
    const ciphers = await unlock(bundle, input.value, COLLECTIONS);
    if (element("remember-input").checked) {
      await remember(accountSubject(), ciphers);
    }
    openLibrary(ciphers);
  } catch (error) {
    element("status-line").textContent =
      UNLOCK_PROBLEMS[error.message] ?? "That recovery key did not work.";
  } finally {
    input.value = "";
  }
}

async function lock() {
  await forget();
  showSignedOut();
}

function selectView(button) {
  currentView = button.dataset.view;
  for (const other of document.querySelectorAll("nav button")) {
    other.setAttribute("aria-pressed", String(other === button));
  }
  render();
}

function followVisibility() {
  if (!library) {
    return;
  }
  if (document.hidden) {
    liveUpdates.abort();
  } else {
    startLiveUpdates();
  }
}

element("sign-in-button").addEventListener("click", startSignIn);
element("unlock-form").addEventListener("submit", submitRecoveryKey);
element("lock-button").addEventListener("click", lock);
element("filter-input").addEventListener("input", render);
for (const button of document.querySelectorAll("nav button")) {
  button.addEventListener("click", () => selectView(button));
}
document.addEventListener("visibilitychange", followVisibility);

const signedIn = await finishSignIn().catch(() => false);
if (!signedIn) {
  showSignedOut();
} else {
  const ciphers = await rememberedCiphers(accountSubject(), COLLECTIONS);
  if (ciphers) {
    openLibrary(ciphers);
  } else {
    show("unlock-form", "Enter your recovery key to decrypt your data on this device.");
  }
}
