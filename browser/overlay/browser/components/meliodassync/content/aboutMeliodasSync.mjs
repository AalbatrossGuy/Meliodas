import {
  KIND_LABELS,
  buildKinds,
  showCounts,
  showDetails,
} from "chrome://browser/content/meliodassync/syncDetails.mjs";
import {
  bindRenewal,
  buildPlaceChoice,
} from "chrome://browser/content/meliodassync/placeChoice.mjs";
import { currentPlace } from "chrome://browser/content/meliodassync/places.mjs";
import { SyncMap } from "chrome://browser/content/meliodassync/syncMap.mjs";
import { currentView } from "chrome://browser/content/meliodassync/syncState.mjs";
import { whileWorking } from "chrome://browser/content/meliodassync/working.mjs";

const MODULE_ROOT = "moz-src:///browser/components/meliodassync/";
const { ACTIVITY_TOPIC, SyncActivity } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncActivity.sys.mjs`);
const { SyncAuth } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncAuth.sys.mjs`);
const { SyncDevices } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncDevices.sys.mjs`);
const { SyncKeys } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncKeys.sys.mjs`);
const { SyncPlace } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncPlace.sys.mjs`);
const { SyncScheduler } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncScheduler.sys.mjs`);
const { SyncSettings } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncSettings.sys.mjs`);
const { TabsEngine } = ChromeUtils.importESModule(`${MODULE_ROOT}TabsEngine.sys.mjs`);
const { BrowserWindowTracker } = ChromeUtils.importESModule(
  "resource:///modules/BrowserWindowTracker.sys.mjs"
);

const STATUS_TOPIC = "meliodas-sync:status";
const RENDER_DELAY_MS = 250;
const DAY_MS = 24 * 60 * 60 * 1000;
const UNNAMED_DEVICE = /^(Meliodas on |Unknown device$)/;
const UNREADABLE_SIGN_IN =
  "Meliodas could not read its saved sync sign-in. Unlock your saved passwords, then reload this page.";
const SIGN_IN_CANCELLED = "sign-in-cancelled";
const QUIET_VIEWS = new Set(["offline", "unreachable"]);
const KEY_PROBLEMS = {
  "wrong-recovery-key": "This key doesn’t open the data stored here.",
  "invalid-recovery-key": "This isn’t a complete recovery key. Check it for typing mistakes.",
  "missing-key-bundle": "The stored data hasn’t arrived yet. Look again in a moment.",
};
const IDLE_HINT = "Select a device or the place that stores your data";

const element = id => document.getElementById(id);
const page = {
  map: null,
  devices: [],
  others: [],
  chosenId: SyncSettings.deviceId,
  problem: null,
  hasRemoteKey: false,
};

function seenText(lastSeen) {
  const seenAt = new Date(lastSeen);
  const minutes = Math.round((seenAt - Date.now()) / 60000);
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (minutes > -60) {
    return minutes > -2 ? "Just now" : relative.format(minutes, "minute");
  }
  if (minutes > -24 * 60) {
    return relative.format(Math.round(minutes / 60), "hour");
  }
  return relative.format(Math.round(minutes / 60 / 24), "day");
}

function shownDevice({ id, name, platform, lastSeen }, index) {
  const isOwn = id === SyncSettings.deviceId;
  return {
    id,
    isOwn,
    title: !name || UNNAMED_DEVICE.test(name) ? `Device ${index + 1}` : name,
    note: isOwn ? "This device" : seenText(lastSeen),
    art: platform === "Darwin" ? "laptop" : "desktop",
    isAway: !isOwn && Date.now() - new Date(lastSeen) > DAY_MS,
    tabs: TabsEngine.devicesById.get(id)?.tabs ?? [],
  };
}

function ownDevice() {
  return {
    id: SyncSettings.deviceId,
    name: SyncSettings.deviceName,
    platform: Services.appinfo.OS,
    lastSeen: Date.now(),
  };
}

async function otherDevices() {
  const listed = await SyncDevices.list(await SyncKeys.rootKey());
  return listed
    .filter(({ id }) => id !== SyncSettings.deviceId)
    .sort((first, second) => first.id.localeCompare(second.id));
}

async function loadDevices(hasKey) {
  page.others = hasKey ? await otherDevices().catch(() => page.others) : [];
  page.devices = [ownDevice(), ...page.others].map(shownDevice);
}

function drawDetails() {
  showDetails(page.chosenId, {
    devices: page.devices,
    lastSealed: SyncActivity.lastSealed,
    onOpenTab: url => TabsEngine.openRemoteTab(url),
  });
}

function choose(id) {
  page.chosenId = id;
  page.map.choose(id);
  drawDetails();
}

async function readRemoteKey() {
  try {
    page.hasRemoteKey = await SyncKeys.hasRemoteKeyBundle();
    page.problem = null;
  } catch (error) {
    page.problem = error;
  }
}

async function situation() {
  const signedIn = await SyncPlace.isConnected();
  const hasKey = signedIn && (await SyncKeys.hasLocalRootKey());
  if (signedIn && !hasKey) {
    await readRemoteKey();
  }
  const { status } = SyncScheduler;
  const problem = hasKey ? null : page.problem;
  return {
    ...status,
    ...(problem && {
      state: "error",
      errors: [problem.message],
      isRefused: problem.status === 403,
    }),
    signedIn,
    hasKey,
    hasRemoteKey: page.hasRemoteKey,
    accountName: SyncAuth.accountName,
    place: currentPlace(),
  };
}

function problemItem(text) {
  const item = document.createElement("li");
  item.textContent = text;
  return item;
}

function showHeader(view, { errors }) {
  element("status-line").textContent = view.title;
  element("status-text").textContent = view.text;
  const problems = QUIET_VIEWS.has(view.name) ? [] : errors;
  element("error-list").replaceChildren(...problems.map(problemItem));
  for (const button of document.querySelectorAll("[data-action]")) {
    const { action } = button.dataset;
    button.hidden = action !== view.action && action !== view.otherAction;
    button.disabled = Boolean(view.isBusy);
    button.toggleAttribute("data-syncing", Boolean(view.isBusy));
  }
}

function accountText({ signedIn, accountName, place }) {
  if (!place.isServer) {
    return [`Syncs through ${place.name}`, place.detail]
      .filter(Boolean)
      .join(": ");
  }
  return signedIn && accountName ? `Signed in as ${accountName}.` : "";
}

function showAccount(now) {
  const { signedIn, hasKey, place } = now;
  element("account-line").textContent = accountText(now);
  element("sign-out-button").hidden = !signedIn;
  element("sign-out-button").textContent = place.isServer
    ? "Sign out"
    : "Disconnect";
  element("renew-secret-button").hidden =
    place.isServer || place.kind === "folder";
  element("server-details-title").textContent = place.isServer
    ? "What the server sees"
    : "What is stored there";
  element("place-section").hidden = signedIn;
  element("rotate-key-button").hidden = !hasKey;
  element("kinds-section").hidden = !hasKey;
  const nameInput = element("device-name-input");
  if (document.activeElement !== nameInput) {
    const { deviceName } = SyncSettings;
    nameInput.value = UNNAMED_DEVICE.test(deviceName) ? "" : deviceName;
  }
}

async function render() {
  const now = await situation().catch(() => null);
  if (!now) {
    element("status-line").textContent = "Sync is locked";
    element("status-text").textContent = UNREADABLE_SIGN_IN;
    return;
  }
  const view = currentView(now);
  showHeader(view, now);
  showAccount(now);
  element("restore-key-form").hidden =
    view.name !== "needs-key" || !now.hasRemoteKey;
  if (!now.signedIn) {
    element("recovery-section").hidden = true;
  }
  await loadDevices(now.hasKey);
  page.map.placeName = now.place.name;
  page.map.setLink(view.link);
  page.map.draw(page.devices, page.chosenId);
  drawDetails();
  if (now.hasKey) {
    await showCounts();
  }
}

async function runAction(action) {
  try {
    await action();
  } catch (error) {
    if (error.message === SIGN_IN_CANCELLED) {
      return;
    }
    SyncScheduler.setStatus({
      state: "error",
      errors: [error.message],
      isRefused: error.status === 403,
    });
  }
  await render();
}

async function showNewKey(makeKey) {
  element("recovery-key-output").textContent = await makeKey();
  element("recovery-section").hidden = false;
}

function startSync() {
  SyncScheduler.syncNow().catch(console.error);
}

const ACTIONS = {
  "sign-in": async () => {
    await SyncAuth.signIn(BrowserWindowTracker.getTopWindow());
    startSync();
  },
  "create-key": async () => {
    await showNewKey(() => SyncKeys.createRootKey());
    startSync();
  },
  sync: async () => startSync(),
  look: async () => {},
  retry: async () => {
    if (await SyncKeys.hasLocalRootKey()) {
      startSync();
    }
  },
};

async function unlock() {
  const problem = element("restore-problem");
  problem.textContent = "";
  try {
    await SyncKeys.restoreRootKey(element("recovery-key-input").value);
  } catch (error) {
    problem.textContent = KEY_PROBLEMS[error.message] ?? error.message;
    return;
  }
  await runAction(ACTIONS.sync);
}

function onPress(button, action) {
  button.addEventListener("click", () =>
    whileWorking(button, () => runAction(action))
  );
}

function bindActions() {
  for (const button of document.querySelectorAll("[data-action]")) {
    onPress(button, ACTIONS[button.dataset.action]);
  }
  onPress(element("sign-out-button"), () => SyncScheduler.signOut());
  onPress(element("rotate-key-button"), () =>
    showNewKey(() => SyncKeys.rotateRecoveryKey())
  );
  element("restore-key-form").addEventListener("submit", event => {
    event.preventDefault();
    whileWorking(event.submitter, unlock);
  });
  element("device-name-input").addEventListener("change", ({ target }) => {
    SyncSettings.deviceName = target.value.trim();
    render();
  });
}

function changesText(count, kind) {
  const noun = count === 1 ? "change" : "changes";
  return `${count.toLocaleString()} ${noun} in ${KIND_LABELS[kind]}`;
}

function showActivity(activity) {
  const { kind, sent, received } = activity;
  const parts = [
    sent && `Sealed and sent ${changesText(sent, kind)}`,
    received && `received and opened ${changesText(received, kind)}`,
  ].filter(Boolean);
  const text = parts.join(", ");
  element("activity-line").textContent = text[0].toUpperCase() + text.slice(1);
  page.map.show(activity);
  if (page.chosenId === "server") {
    drawDetails();
  }
}

let renderTimer = null;
const observer = {
  observe(subject, topic) {
    if (topic === ACTIVITY_TOPIC) {
      showActivity(subject.wrappedJSObject);
      return;
    }
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, RENDER_DELAY_MS);
  },
};

function watchSync() {
  const topics = [STATUS_TOPIC, ACTIVITY_TOPIC];
  topics.forEach(topic => Services.obs.addObserver(observer, topic));
  window.addEventListener("unload", () =>
    topics.forEach(topic => Services.obs.removeObserver(observer, topic))
  );
}

page.map = await SyncMap.create(element("sync-map"), choose);
bindActions();
async function syncAndRender() {
  startSync();
  await render();
}
buildPlaceChoice(syncAndRender);
bindRenewal(syncAndRender);
buildKinds((kind, isOn) =>
  SyncScheduler.chooseKind(kind, isOn).catch(console.error)
);
element("activity-line").textContent = IDLE_HINT;
watchSync();
await render();
