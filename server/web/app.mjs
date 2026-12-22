import { followChanges } from "./changes.mjs";
import { LibraryCollection } from "./library.mjs";
import { fetchFromSync, finishSignIn, startSignIn } from "./session.mjs";
import { forget, remember, rememberedCiphers, unlock } from "./vault.mjs";
import { renderView } from "./views.mjs";

const COLLECTIONS = ["tabs", "bookmarks", "history"];
const SCREENS = ["sign-in-button", "unlock-form", "library"];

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

function startLiveUpdates() {
  liveUpdates?.abort();
  liveUpdates = new AbortController();
  followChanges(liveUpdates.signal, {
    onOpen: async () => {
      await refresh(COLLECTIONS);
      element("status-line").textContent = "Up to date";
    },
    onChange: collection => refresh([collection]).catch(() => null),
    onSignedOut: showSignedOut,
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
      await remember(ciphers);
    }
    openLibrary(ciphers);
  } catch (error) {
    const missingKey = error.message === "sync-server-404";
    element("status-line").textContent = missingKey
      ? "Set up sync in Meliodas on your computer first."
      : "That recovery key did not work.";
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
  const ciphers = await rememberedCiphers(COLLECTIONS);
  if (ciphers) {
    openLibrary(ciphers);
  } else {
    show("unlock-form", "Enter your recovery key to decrypt your data on this device.");
  }
}
