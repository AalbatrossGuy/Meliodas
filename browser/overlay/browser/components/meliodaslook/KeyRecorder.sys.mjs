import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { CustomKeysParent } from "moz-src:///browser/components/customkeys/CustomKeysParent.sys.mjs";
import { ShortcutUtils } from "resource://gre/modules/ShortcutUtils.sys.mjs";
import { modifierCaps } from "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs";
import { isSystemShortcut } from "moz-src:///browser/components/meliodaslook/SystemShortcuts.sys.mjs";

const IS_MAC = AppConstants.platform === "macosx";
const EVENTS = ["keydown", "keyup"];
const MODIFIERS = ["Alt", "AltGraph", "Control", "Meta", "Shift"];
const LOCK_KEYS = ["VK_CAPS_LOCK", "VK_NUM_LOCK", "VK_SCROLL_LOCK"];
const FUNCTION_KEY = /^VK_F\d+$/;

function hasHeldKey({ altKey, ctrlKey, metaKey }) {
  return altKey || ctrlKey || metaKey;
}

function isKnownKey({ key, keycode }) {
  return key
    ? key.length === 1
    : `DOM_${keycode}` in KeyboardEvent && !LOCK_KEYS.includes(keycode);
}

function typesCharacters({ altKey, ctrlKey, metaKey }, { key }) {
  return Boolean(key) && altKey && !metaKey && ctrlKey !== IS_MAC;
}

function problemWith(event, shortcut) {
  if (isSystemShortcut(event, shortcut)) {
    return "system";
  }
  if (!hasHeldKey(event) && !FUNCTION_KEY.test(shortcut.keycode)) {
    return "bare";
  }
  if (!shortcut.isValid || !isKnownKey(shortcut)) {
    return "unusable";
  }
  if (ShortcutUtils.getSystemActionForEvent(event)) {
    return "reserved";
  }
  return typesCharacters(event, shortcut) ? "typing" : null;
}

export class KeyRecorder {
  #window;
  #onHeld;
  #onShortcut;
  #onCancel;
  #reader;
  #isStopped = false;
  #heldCode = null;

  constructor(window, { onHeld, onShortcut, onCancel }) {
    this.#window = window;
    this.#onHeld = onHeld;
    this.#onShortcut = onShortcut;
    this.#onCancel = onCancel;
    this.#reader = Object.create(CustomKeysParent.prototype, {
      sendAsyncMessage: {
        value: (_name, shortcut) => {
          this.pressed = shortcut;
        },
      },
    });
    for (const type of EVENTS) {
      window.addEventListener(type, this, { capture: true });
    }
  }

  handleEvent(event) {
    const isModifier = MODIFIERS.includes(event.key);
    const isKeyDown = event.type === "keydown";
    const isHeld = event.repeat || (!IS_MAC && event.code === this.#heldCode);
    if (!isModifier) {
      this.#heldCode = isKeyDown ? event.code : null;
    }
    if (isKeyDown && isHeld) {
      event.preventDefault();
      event.stopPropagation();
    } else if (this.#isStopped) {
      this.#letGo(isModifier);
    } else if (isKeyDown) {
      this.#read(event);
    } else {
      this.#onHeld(this.#heldCaps(event));
    }
  }

  #read(event) {
    if (event.key === "Tab" && !hasHeldKey(event)) {
      this.#heldCode = null;
      return;
    }
    this.#reader.handleEvent(event);
    if (event.key === "Escape" && !hasHeldKey(event) && !event.shiftKey) {
      this.#onCancel();
    } else if (this.pressed.isModifier) {
      this.#onHeld(modifierCaps(this.pressed.modifiers));
    } else {
      this.#onShortcut(this.pressed, problemWith(event, this.pressed));
    }
  }

  #heldCaps({ altKey, ctrlKey, metaKey, shiftKey }) {
    const held = { alt: altKey, control: ctrlKey, meta: metaKey, shift: shiftKey };
    return modifierCaps(Object.keys(held).filter(name => held[name]).join(","));
  }

  stop() {
    this.#isStopped = true;
    if (!this.#heldCode) {
      this.#letGo();
    }
  }

  #letGo(isModifier = false) {
    if (isModifier) {
      return;
    }
    for (const type of EVENTS) {
      this.#window.removeEventListener(type, this, { capture: true });
    }
  }
}
