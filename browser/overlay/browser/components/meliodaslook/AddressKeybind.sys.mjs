import {
  capsOfElement,
  KEY_SEPARATOR,
  spokenKeys,
} from "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs";

const KEY_IDS = ["focusURLBar", "focusURLBar2", "key_openAddressBar"];

export const ADDRESS_KEYBIND_TOPIC = "meliodas-address-keybind-changed";

function addressKeys({ document }) {
  return KEY_IDS.map(id => document.getElementById(id)).filter(Boolean);
}

export function addressKeybind(window) {
  const caps =
    addressKeys(window)
      .map(capsOfElement)
      .find(({ length }) => length) ?? [];
  return { caps, text: caps.join(KEY_SEPARATOR), spoken: spokenKeys(caps) };
}

export function followAddressKeybind(window) {
  const watcher = new window.MutationObserver(() =>
    Services.obs.notifyObservers(window, ADDRESS_KEYBIND_TOPIC)
  );
  for (const key of addressKeys(window)) {
    watcher.observe(key, { attributeFilter: ["key", "keycode", "modifiers"] });
  }
  window.addEventListener("unload", () => watcher.disconnect(), { once: true });
}
