import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { ShortcutUtils } from "resource://gre/modules/ShortcutUtils.sys.mjs";
import {
  capsOf,
  hasSameKeys,
} from "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
  BuiltInTools:
    "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs",
});

const IS_MAC = AppConstants.platform === "macosx";
const MODIFIER_NAMES = {
  control: IS_MAC ? "MacCtrl" : "Ctrl",
  accel: IS_MAC ? "Command" : "Ctrl",
  alt: "Alt",
  shift: "Shift",
};
const KEY_NAMES = { ",": "Comma", ".": "Period", " ": "Space" };
const KEYCODE_NAMES = {
  VK_LEFT: "Left",
  VK_RIGHT: "Right",
  VK_UP: "Up",
  VK_DOWN: "Down",
  VK_PAGE_UP: "PageUp",
  VK_PAGE_DOWN: "PageDown",
  VK_HOME: "Home",
  VK_END: "End",
  VK_INSERT: "Insert",
  VK_DELETE: "Delete",
};
const OPENING_COMMANDS = [
  "_execute_action",
  "_execute_browser_action",
  "_execute_page_action",
  "_execute_sidebar_action",
];

function readShortcut(text) {
  if (!text) {
    return null;
  }
  const modifiers = text.split("+");
  const name = modifiers.pop();
  const typed = Object.keys(KEY_NAMES).find(key => KEY_NAMES[key] === name);
  const main = /^\d$/.test(name) ? name : typed;
  const [attribute, value] = main
    ? ["key", main]
    : ShortcutUtils.getKeyAttribute(name);
  return {
    modifiers: ShortcutUtils.getModifiersAttribute(modifiers),
    [attribute]: value,
  };
}

function writeShortcut({ modifiers, key, keycode }) {
  const names = modifiers
    .split(",")
    .filter(Boolean)
    .map(name => MODIFIER_NAMES[name]);
  const main = keycode
    ? (KEYCODE_NAMES[keycode] ?? keycode.replace("VK_", ""))
    : (KEY_NAMES[key] ?? key);
  return [...names, main].join("+");
}

class ExtensionKeybind {
  #shortcuts;
  #command;

  constructor(addon, shortcuts, command) {
    this.#shortcuts = shortcuts;
    this.#command = command;
    this.id = `${addon.id}/${command.name}`;
    this.extension = lazy.BuiltInTools.get(addon.id)?.name ?? addon.name;
    this.description = command.description || command.name;
    this.isOpening =
      !command.description && OPENING_COMMANDS.includes(command.name);
    this.caps = capsOf(readShortcut(command.shortcut));
    this.isFixed = false;
    this.defaultCaps = capsOf(readShortcut(this.#default));
    this.isChanged = (command.shortcut ?? "") !== this.#default;
  }

  get #default() {
    return this.#shortcuts.manifestCommands.get(this.#command.name)?.shortcut ?? "";
  }

  uses(caps) {
    return hasSameKeys(this.caps, caps);
  }

  release() {
    return this.clear();
  }

  accepts(shortcut) {
    const text = writeShortcut(shortcut);
    return ShortcutUtils.validate(text) === ShortcutUtils.IS_VALID;
  }

  change(shortcut) {
    return this.#save(writeShortcut(shortcut));
  }

  clear() {
    return this.#save("");
  }

  reset() {
    return this.#shortcuts.resetCommand(this.#command.name);
  }

  #save(shortcut) {
    return this.#shortcuts.updateCommand({ name: this.#command.name, shortcut });
  }
}

async function keybindsOf(addon) {
  const shortcuts = WebExtensionPolicy.getByID(addon.id)?.extension?.shortcuts;
  const commands = (await shortcuts?.allCommands()) ?? [];
  return commands.map(
    command => new ExtensionKeybind(addon, shortcuts, command)
  );
}

export async function readExtensionKeybinds() {
  const addons = await lazy.AddonManager.getAddonsByTypes(["extension"]);
  const lists = await Promise.all(
    addons
      .filter(({ isActive }) => isActive)
      .sort((first, second) => first.name.localeCompare(second.name))
      .map(keybindsOf)
  );
  return lists.flat();
}
