import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  UpdateChecker:
    "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs",
});

const ICONS = "chrome://global/skin/icons";
const TICK = { icon: `${ICONS}/check-filled.svg`, tone: "good" };
const WARNING = { icon: `${ICONS}/warning.svg`, tone: "problem" };
const BUSY = { icon: `${ICONS}/loading.svg`, tone: "busy" };
const NEWS = { icon: "chrome://browser/skin/update-badge.svg", tone: "news" };
const CHECK = { button: "update-status-check", action: "check" };

const STATES = {
  checkForUpdates: { l10nId: "update-status-idle", ...NEWS, ...CHECK },
  checkingForUpdates: {
    l10nId: "update-status-checking",
    ...BUSY,
    button: "update-status-check",
  },
  noUpdatesFound: { l10nId: "update-status-latest", ...TICK, ...CHECK },
  downloadAndInstall: {
    l10nId: "update-status-available",
    ...NEWS,
    button: "update-status-install",
    action: "download",
  },
  packageAvailable: {
    l10nId: "update-status-available",
    ...NEWS,
    button: "update-status-download",
    action: "openDownload",
  },
  downloading: { l10nId: "update-status-downloading", ...BUSY },
  applying: { l10nId: "update-status-installing", ...BUSY },
  apply: {
    l10nId: "update-status-ready",
    ...TICK,
    button: "update-status-restart",
    action: "restart",
  },
  restarting: { l10nId: "update-status-restarting", ...BUSY },
  checkingFailed: { l10nId: "update-status-failed", ...WARNING, ...CHECK },
  downloadFailed: {
    l10nId: "update-status-download-failed",
    ...WARNING,
    ...CHECK,
  },
  policyDisabled: { l10nId: "update-status-off", ...WARNING },
  otherInstanceHandlingUpdates: {
    l10nId: "update-status-elsewhere",
    ...BUSY,
  },
  unsupportedSystem: { l10nId: "update-status-old-system", ...WARNING },
  manualUpdate: { l10nId: "update-status-broken", ...WARNING },
  internalError: { l10nId: "update-status-broken", ...WARNING },
  noUpdater: { l10nId: "update-status-broken", ...WARNING },
};

const MAIN_ACTIONS = new Set(["download", "openDownload", "restart"]);

window.MozXULElement.insertFTLIfNeeded("browser/meliodasUpdates.ftl");

function create(tag, className) {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

class UpdateStatus extends HTMLElement {
  updateVersion = "";
  transfer = "";
  isPackage = false;
  #value = "";
  #hadFocus = false;

  get value() {
    return this.#value;
  }

  set value(value) {
    const wasChecking = this.#value === "checkingForUpdates";
    if (
      value === "noUpdatesFound" &&
      (wasChecking || !lazy.UpdateChecker.lastCheck)
    ) {
      lazy.UpdateChecker.rememberLatest();
    }
    this.#value = value;
    this.render();
  }

  connectedCallback() {
    if (this.icon) {
      return;
    }
    this.icon = create("img", "update-status-icon");
    this.icon.alt = "";
    this.label = create("strong", "update-status-label");
    this.details = create("span", "update-status-details");
    const message = create("div", "update-status-text");
    message.role = "status";
    message.append(this.label, this.details);
    this.button = create("moz-button", "update-status-button");
    this.button.addEventListener("click", () => this.act());
    this.replaceChildren(this.icon, message, this.button);
    this.render();
  }

  shownState() {
    const isLatest =
      this.value === "checkForUpdates" && lazy.UpdateChecker.isKnownLatest();
    return STATES[isLatest ? "noUpdatesFound" : this.value];
  }

  render() {
    const state = this.shownState();
    this.hidden = !state;
    if (!state || !this.icon) {
      return;
    }
    const facts = {
      version: Services.prefs.getStringPref("meliodas.version", ""),
      newVersion: this.updateVersion,
      transfer: this.transfer,
      checked: lazy.UpdateChecker.lastCheck,
      wasChecked: lazy.UpdateChecker.lastCheck ? "yes" : "no",
    };
    this.dataset.tone = state.tone;
    this.icon.src = state.icon;
    document.l10n.setAttributes(this.label, state.l10nId, facts);
    document.l10n.setAttributes(this.details, `${state.l10nId}-details`, facts);
    this.renderButton(state);
  }

  renderButton({ button, action }) {
    this.#hadFocus ||= document.activeElement === this.button;
    this.button.hidden = !button;
    this.button.disabled = !action;
    this.button.type = MAIN_ACTIONS.has(action) ? "primary" : "default";
    if (button) {
      document.l10n.setAttributes(this.button, button);
    }
    if (action && this.#hadFocus) {
      this.#hadFocus = false;
      this.button.updateComplete.then(() => this.button.focus());
    }
  }

  act() {
    const { action } = this.shownState();
    const actions = {
      check: () =>
        this.isPackage
          ? lazy.UpdateChecker.checkNow()
          : window.gAppUpdater.checkForUpdates(),
      download: () => window.gAppUpdater.startDownload(),
      restart: () => window.gAppUpdater.buttonRestartAfterDownload(),
      openDownload: () =>
        lazy.UpdateChecker.openDownload(
          window.browsingContext.topChromeWindow
        ),
    };
    actions[action]?.();
  }
}

customElements.define("update-status", UpdateStatus);

export function addPackageUpdates(isShown) {
  Preferences.addSetting({
    id: "packageUpdates",
    visible: isShown,
    setup(emitChange) {
      const { topic } = lazy.UpdateChecker;
      Services.obs.addObserver(emitChange, topic);
      return () => Services.obs.removeObserver(emitChange, topic);
    },
    get: () => lazy.UpdateChecker.state,
    getControlConfig(config) {
      config.controlAttrs = {
        ".isPackage": true,
        ".updateVersion": lazy.UpdateChecker.newVersion,
      };
      return config;
    },
  });
}
