const MODULE_ROOT = "moz-src:///browser/components/meliodassync/";
const { SyncScheduler } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncScheduler.sys.mjs`);
const { SyncAuth } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncAuth.sys.mjs`);
const { SyncKeys } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncKeys.sys.mjs`);
const { SyncClient } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncClient.sys.mjs`);
const { SyncSettings } = ChromeUtils.importESModule(`${MODULE_ROOT}SyncSettings.sys.mjs`);
const { TabsEngine } = ChromeUtils.importESModule(`${MODULE_ROOT}TabsEngine.sys.mjs`);
const { BrowserWindowTracker } = ChromeUtils.importESModule(
  "resource:///modules/BrowserWindowTracker.sys.mjs"
);

const STATUS_TOPIC = "meliodas-sync:status";
const STATE_LABELS = {
  idle: "Up to date",
  syncing: "Syncing",
  error: "Sync failed",
  "signed-out": "Signed out",
  "needs-key": "Waiting for the encryption key",
};

const FIRST_SYNC_LABEL = "Not synced yet";
const ATTENTION_LABEL = "Needs attention";
const UNREADABLE_SIGN_IN =
  "Meliodas could not read its saved sync sign-in. Unlock your saved passwords, then reload this page.";

const element = id => document.getElementById(id);

function setHidden(id, hidden) {
  element(id).hidden = hidden;
}

function listItem(text, className = "") {
  const item = document.createElement("li");
  item.textContent = text;
  item.className = className;
  return item;
}

function statusLabel({ state, unreadable, lastSyncAt }) {
  if (state === "idle" && !lastSyncAt) {
    return FIRST_SYNC_LABEL;
  }
  const needsAttention = state === "idle" && unreadable > 0;
  return needsAttention ? ATTENTION_LABEL : (STATE_LABELS[state] ?? state);
}

function renderStatus() {
  const { lastSyncAt, errors } = SyncScheduler.status;
  element("status-line").textContent = statusLabel(SyncScheduler.status);
  element("last-sync-line").textContent = lastSyncAt
    ? `Last sync ${new Date(lastSyncAt).toLocaleString()}`
    : FIRST_SYNC_LABEL;
  element("error-list").replaceChildren(...errors.map(text => listItem(text)));
}

function renderRemoteTabs() {
  const sections = TabsEngine.remoteDevices.map(device => {
    const group = document.createElement("div");
    const heading = document.createElement("h3");
    heading.className = "group";
    heading.textContent = device.deviceName;
    const list = document.createElement("ul");
    list.className = "rows";
    list.replaceChildren(...device.tabs.map(remoteTabItem));
    group.replaceChildren(heading, list);
    return group;
  });
  element("remote-tabs").replaceChildren(...sections);
  setHidden("tabs-section", !sections.length);
}

function remoteTabItem(tab) {
  const item = listItem("");
  const button = document.createElement("button");
  button.className = "row remote-tab";
  const icon = document.createElement("img");
  icon.src = `page-icon:${tab.url}`;
  icon.alt = "";
  icon.className = "site-icon";
  const title = document.createElement("span");
  title.className = "names one-line";
  title.textContent = tab.title || tab.url;
  button.replaceChildren(icon, title);
  button.addEventListener("click", () => TabsEngine.openRemoteTab(tab.url));
  item.replaceChildren(button);
  return item;
}

function deviceItem({ id, name, platform, last_seen: lastSeen }) {
  const own = id === SyncSettings.deviceId ? " (this device)" : "";
  const item = listItem("", "row");
  const names = document.createElement("span");
  names.className = "names";
  const title = document.createElement("strong");
  title.textContent = `${name}${own}`;
  const details = document.createElement("span");
  details.className = "meta";
  details.textContent = `${platform} · ${new Date(lastSeen).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })}`;
  names.append(title, details);
  item.append(names);
  return item;
}

async function renderDevices() {
  const listed = await SyncClient.listDevices().catch(() => null);
  const items = (Array.isArray(listed) ? listed : []).map(deviceItem);
  element("device-list").replaceChildren(...items);
  setHidden("devices-section", !items.length);
}

async function renderKeySection() {
  const hasRemote = await SyncKeys.hasRemoteKeyBundle().catch(() => false);
  element("key-line").textContent = hasRemote
    ? "Enter the recovery key you saved when you first set up sync."
    : "Create a recovery key. Store it somewhere safe; it is the only way to read your synced data on a new device.";
  setHidden("create-key-button", hasRemote);
  setHidden("restore-key-form", !hasRemote);
}

function showUnreadableSignIn() {
  element("status-line").textContent = STATE_LABELS.error;
  element("account-line").textContent = UNREADABLE_SIGN_IN;
}

async function savedSignIn() {
  const signedIn = await SyncAuth.isSignedIn();
  const hasKey = signedIn && (await SyncKeys.hasLocalRootKey());
  return { signedIn, hasKey };
}

async function render() {
  renderStatus();
  const signIn = await savedSignIn().catch(() => null);
  if (!signIn) {
    showUnreadableSignIn();
    return;
  }
  await renderAccount(signIn);
}

async function renderAccount({ signedIn, hasKey }) {
  element("account-line").textContent = signedIn
    ? "Signed in with your Keycloak account."
    : "Sign in with your Keycloak account to sync bookmarks, history, tabs and settings.";
  setHidden("sign-in-button", signedIn);
  setHidden("sign-out-button", !signedIn);
  setHidden("key-section", !signedIn || hasKey);
  setHidden("sync-section", !hasKey);
  if (!hasKey) {
    setHidden("devices-section", true);
    setHidden("tabs-section", true);
  }
  if (!signedIn) {
    setHidden("recovery-section", true);
  }
  if (signedIn && !hasKey) {
    await renderKeySection();
  }
  if (hasKey) {
    const nameInput = element("device-name-input");
    if (document.activeElement !== nameInput) {
      nameInput.value = SyncSettings.deviceName;
    }
    renderRemoteTabs();
    await renderDevices();
  }
}

async function runAction(action) {
  try {
    await action();
  } catch (error) {
    SyncScheduler.setStatus({ state: "error", errors: [error.message] });
  }
  await render();
}

function bindActions() {
  element("sign-in-button").addEventListener("click", () =>
    runAction(() => SyncAuth.signIn(BrowserWindowTracker.getTopWindow()))
  );
  element("sign-out-button").addEventListener("click", () =>
    runAction(() => SyncScheduler.signOut())
  );
  element("create-key-button").addEventListener("click", () =>
    runAction(async () => {
      const recoveryKey = await SyncKeys.createRootKey();
      element("recovery-key-output").textContent = recoveryKey;
      setHidden("recovery-section", false);
      await SyncScheduler.syncNow();
    })
  );
  element("restore-key-form").addEventListener("submit", event => {
    event.preventDefault();
    runAction(async () => {
      await SyncKeys.restoreRootKey(element("recovery-key-input").value);
      await SyncScheduler.syncNow();
    });
  });
  element("sync-now-button").addEventListener("click", () =>
    runAction(() => SyncScheduler.syncNow())
  );
  element("rotate-key-button").addEventListener("click", () =>
    runAction(async () => {
      element("recovery-key-output").textContent =
        await SyncKeys.rotateRecoveryKey();
      setHidden("recovery-section", false);
    })
  );
  element("device-name-input").addEventListener("change", event => {
    SyncSettings.deviceName = event.target.value.trim() || SyncSettings.deviceName;
  });
}

let renderTimer = null;
const scheduleRender = () => {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 250);
};
const statusObserver = { observe: scheduleRender };
Services.obs.addObserver(statusObserver, STATUS_TOPIC);
window.addEventListener("unload", () =>
  Services.obs.removeObserver(statusObserver, STATUS_TOPIC)
);
bindActions();
render();
