import "chrome://global/content/elements/moz-toggle.mjs";
import { iconAddress } from "chrome://browser/content/meliodaslook/settingsNavigation.mjs";
import { AddonManagerListenerHandler } from "chrome://mozapps/content/extensions/aboutaddons-utils.mjs";

const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs"
);

const PROTECTED_VIDEO = "gmp-widevinecdm";
const PROTECTED_VIDEO_PREF = "media.eme.enabled";
const KNOWN_HELPERS = {
  [PROTECTED_VIDEO]: ["extensions-protected-video", "settings-tabs"],
  "gmp-widevinecdm-l1": ["extensions-protected-video-4k", "settings-tabs"],
  "gmp-gmpopenh264": ["extensions-video-calls", "video-calls"],
};
const OTHER_HELPER_ICON = "settings-extensions";

function place({ id }) {
  const ids = Object.keys(KNOWN_HELPERS);
  return ids.includes(id) ? ids.indexOf(id) : ids.length;
}

async function listHelpers() {
  const helpers = await AddonManager.getAddonsByTypes(["plugin"]);
  const isProtectedVideoOff = !Services.prefs.getBoolPref(PROTECTED_VIDEO_PREF);
  if (isProtectedVideoOff) {
    helpers.push({ id: PROTECTED_VIDEO });
  }
  return helpers.sort((one, other) => place(one) - place(other));
}

async function isOn(id) {
  const helper = await AddonManager.getAddonByID(id);
  return helper?.userDisabled === false;
}

async function turn(id, on) {
  if (id === PROTECTED_VIDEO) {
    Services.prefs.setBoolPref(PROTECTED_VIDEO_PREF, on);
  }
  const helper = await AddonManager.getAddonByID(id);
  await (on ? helper?.enable() : helper?.disable());
}

class VideoHelpers extends HTMLElement {
  #toggles = [];
  #followSettings = () => this.#refresh();
  #stop = () => {
    window.removeEventListener("unload", this.#stop);
    AddonManagerListenerHandler.removeListener(this);
    Services.prefs.removeObserver(PROTECTED_VIDEO_PREF, this.#followSettings);
  };

  connectedCallback() {
    AddonManagerListenerHandler.addListener(this);
    Services.prefs.addObserver(PROTECTED_VIDEO_PREF, this.#followSettings);
    window.addEventListener("unload", this.#stop);
    this.#showAll().catch(console.error);
  }

  disconnectedCallback() {
    this.#stop();
  }

  onPropertyChanged() {
    this.#refresh();
  }

  onEnabled() {
    this.#refresh();
  }

  onDisabled() {
    this.#refresh();
  }

  async #showAll() {
    const helpers = await listHelpers();
    this.#toggles = helpers.map(helper => this.#toggle(helper));
    const rows = helpers.map((helper, index) =>
      this.#row(helper, this.#toggles[index])
    );
    this.replaceChildren(...rows);
    await this.#refresh();
  }

  async #refresh() {
    for (const toggle of this.#toggles) {
      toggle.pressed = await isOn(toggle.id);
      toggle.parentElement.toggleAttribute("turned-off", !toggle.pressed);
    }
  }

  #row(helper, toggle) {
    const [l10nId, icon] = KNOWN_HELPERS[helper.id] ?? [null, OTHER_HELPER_ICON];
    const row = document.createElement("div");
    row.className = "meliodas-row";
    const picture = document.createElement("img");
    picture.src = iconAddress(icon);
    picture.alt = "";
    const text = document.createElement("div");
    const name = document.createElement("h3");
    const description = document.createElement("p");
    if (l10nId) {
      document.l10n.setAttributes(name, l10nId);
      document.l10n.setAttributes(description, `${l10nId}-description`);
    } else {
      name.textContent = helper.name;
      description.textContent = helper.description;
    }
    text.append(name, description);
    row.append(picture, text, toggle);
    return row;
  }

  #toggle({ id, name }) {
    const toggle = document.createElement("moz-toggle");
    toggle.id = id;
    if (KNOWN_HELPERS[id]) {
      document.l10n.setAttributes(toggle, `${KNOWN_HELPERS[id][0]}-switch`);
    } else {
      toggle.ariaLabel = name;
    }
    toggle.addEventListener("toggle", () =>
      turn(id, toggle.pressed)
        .catch(console.error)
        .finally(() => this.#refresh())
    );
    return toggle;
  }
}
customElements.define("video-helpers", VideoHelpers);
