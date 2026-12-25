import { CustomKeys } from "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs";
import { readExtensionKeybinds } from "moz-src:///browser/components/meliodaslook/ExtensionKeybinds.sys.mjs";
import {
  capsOf,
  capsOfElement,
  hasSameKeys,
} from "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs";
import {
  FIXED_KEYS,
  KEYBIND_GROUPS,
  MIRRORED_KEYS,
  OTHER_KEYS,
  UNUSED_KEYS,
} from "moz-src:///browser/components/meliodaslook/KeybindGroups.sys.mjs";

export const KEYBINDS_TOPIC = "meliodas-keybinds-changed";
export const EXTENSIONS_GROUP = "extensions";

class BrowserKeybind {
  #document;
  #own;
  #others;

  constructor({ document }, id) {
    this.#document = document;
    this.#own = [id, ...(MIRRORED_KEYS[id] ?? [])];
    this.#others = OTHER_KEYS[id] ?? [];
    this.id = id;
    const element = document.getElementById(id);
    this.isSystemSet = CustomKeys.isSystemAssigned(element);
    this.isFixed =
      this.isSystemSet ||
      FIXED_KEYS.includes(id) ||
      element.getAttribute("internal") === "true";
    this.caps = capsOfElement(element);
    this.defaultCaps = capsOf(CustomKeys.getDefaultKey(id));
    this.isChanged = this.#all.some(key => CustomKeys.getDefaultKey(key));
  }

  get #all() {
    return [...this.#own, ...this.#others];
  }

  #keysWith(caps) {
    return this.#all.filter(id =>
      hasSameKeys(capsOfElement(this.#document.getElementById(id)), caps)
    );
  }

  uses(caps) {
    return this.#keysWith(caps).length > 0;
  }

  accepts() {
    return true;
  }

  change({ modifiers, key, keycode }) {
    this.#own.forEach(id =>
      CustomKeys.changeKey(id, { modifiers, key, keycode })
    );
    this.#others.forEach(id => CustomKeys.clearKey(id));
  }

  clear() {
    this.#all.forEach(id => CustomKeys.clearKey(id));
  }

  release(caps) {
    if (hasSameKeys(this.caps, caps)) {
      this.clear();
    } else {
      this.#keysWith(caps).forEach(id => CustomKeys.clearKey(id));
    }
  }

  reset() {
    this.#all.forEach(id => CustomKeys.resetKey(id));
  }
}

function fixedKeybind({ id, shortcuts }) {
  const [caps, ...otherCaps] = shortcuts.map(capsOf);
  return {
    id,
    caps,
    otherCaps,
    isFixed: true,
    isChanged: false,
    uses: wanted =>
      [caps, ...otherCaps].some(own => hasSameKeys(own, wanted)),
  };
}

function keybindFor(window, entry) {
  if (typeof entry !== "string") {
    return (entry.isUsed?.() ?? true) ? fixedKeybind(entry) : null;
  }
  return window.document.getElementById(entry)
    ? new BrowserKeybind(window, entry)
    : null;
}

export function readBrowserKeybinds(window) {
  return Object.entries(KEYBIND_GROUPS).flatMap(([group, entries]) =>
    entries
      .map(entry => keybindFor(window, entry))
      .filter(Boolean)
      .map(keybind => Object.assign(keybind, { group }))
  );
}

export async function readKeybinds(window) {
  const extensionKeybinds = await readExtensionKeybinds();
  return [
    ...readBrowserKeybinds(window),
    ...extensionKeybinds.map(keybind =>
      Object.assign(keybind, { group: EXTENSIONS_GROUP })
    ),
  ];
}

export function findConflict(keybinds, keybind, meanings) {
  for (const caps of meanings) {
    const other = keybinds.find(
      each => each.id !== keybind.id && each.uses(caps)
    );
    if (other) {
      const { name, isFixed } = other;
      return { name, isFixed, release: () => other.release(caps) };
    }
  }
  return null;
}

function announce() {
  Services.obs.notifyObservers(null, KEYBINDS_TOPIC);
}

function releaseUnused({ document }, caps) {
  for (const id of UNUSED_KEYS) {
    if (hasSameKeys(capsOfElement(document.getElementById(id)), caps)) {
      CustomKeys.clearKey(id);
    }
  }
}

export async function changeKeybind(window, keybind, shortcut, conflict) {
  const caps = capsOf(shortcut);
  await conflict?.release();
  releaseUnused(window, caps);
  await keybind.change(shortcut);
  announce();
}

export async function clearKeybind(keybind) {
  await keybind.clear();
  announce();
}

export async function resetKeybind(keybind, conflict) {
  await conflict?.release();
  await keybind.reset();
  announce();
}

export async function resetAllKeybinds(keybinds) {
  CustomKeys.resetAll();
  for (const keybind of keybinds) {
    if (keybind.group === EXTENSIONS_GROUP && keybind.isChanged) {
      await keybind.reset();
    }
  }
  announce();
}
