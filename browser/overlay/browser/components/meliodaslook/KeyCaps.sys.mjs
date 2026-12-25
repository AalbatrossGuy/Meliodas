import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { ShortcutUtils } from "resource://gre/modules/ShortcutUtils.sys.mjs";

const IS_MAC = AppConstants.platform === "macosx";
const MODIFIER_ORDER = IS_MAC
  ? ["control", "alt", "shift", "accel"]
  : ["accel", "meta", "alt", "shift"];
const SAME_MODIFIERS = IS_MAC
  ? { ctrl: "control", meta: "accel" }
  : { ctrl: "accel", control: "accel" };
const KEY_SYMBOLS = {
  VK_LEFT: "←",
  VK_RIGHT: "→",
  VK_UP: "↑",
  VK_DOWN: "↓",
  ...(IS_MAC && { VK_BACK: "⌫", VK_DELETE: "⌦" }),
};
const KEY_WORDS = {
  "⌘": ["Command", "cmd"],
  "⌥": ["Option", "opt", "alt"],
  "⌃": ["Control", "ctrl"],
  "⇧": ["Shift"],
  Ctrl: ["Control"],
  Win: ["Windows", "super", "meta"],
  "←": ["Left arrow"],
  "→": ["Right arrow"],
  "↑": ["Up arrow"],
  "↓": ["Down arrow"],
  "⌫": ["Delete", "backspace"],
  "⌦": ["Forward delete", "del"],
  Del: ["Delete"],
  Esc: ["Escape"],
  Enter: ["Enter", "return"],
  Return: ["Return", "enter"],
  "Page Up": ["Page up", "pageup", "pgup"],
  "Page Down": ["Page down", "pagedown", "pgdn"],
  "+": ["Plus"],
  "-": ["Minus"],
  "=": ["Equals"],
  ",": ["Comma"],
  ".": ["Full stop", "period", "dot"],
  "/": ["Slash"],
  "[": ["Left bracket"],
  "]": ["Right bracket"],
};

export const KEY_SEPARATOR = IS_MAC ? "" : "+";

function modifierCap(name) {
  return ShortcutUtils.getModifierString(name).replace(/\+$/, "");
}

const SHIFT = modifierCap("shift");

export function modifierCaps(modifiers) {
  const names = (modifiers ?? "").split(/[,\s]+/);
  const held = new Set(names.map(name => SAME_MODIFIERS[name] ?? name));
  return MODIFIER_ORDER.filter(name => held.has(name)).map(modifierCap);
}

function mainCap({ key, keycode }) {
  if (key === " ") {
    return "Space";
  }
  const cap =
    KEY_SYMBOLS[keycode?.toUpperCase()] ??
    ShortcutUtils.getKeyString(keycode, key);
  return !keycode && cap.length > key.length ? key : cap;
}

export function capsOf(shortcut) {
  return shortcut?.key || shortcut?.keycode
    ? [...modifierCaps(shortcut.modifiers), mainCap(shortcut)]
    : [];
}

export function capsOfElement(element) {
  const [modifiers, key, keycode] = ["modifiers", "key", "keycode"].map(name =>
    element?.getAttribute(name)
  );
  return capsOf({ modifiers, key, keycode });
}

function isPunctuation(cap) {
  return (
    cap?.length === 1 &&
    !/[\p{L}\d]/u.test(cap) &&
    !Object.values(KEY_SYMBOLS).includes(cap)
  );
}

export function meaningsOf(pressedCaps) {
  const canIgnoreShift =
    pressedCaps.includes(SHIFT) && isPunctuation(pressedCaps.at(-1));
  return canIgnoreShift
    ? [pressedCaps, pressedCaps.filter(cap => cap !== SHIFT)]
    : [pressedCaps];
}

export function hasSameKeys(first, second) {
  return Boolean(first.length) && first.join(" ") === second.join(" ");
}

export function spokenKeys(caps) {
  return caps.map(cap => KEY_WORDS[cap]?.[0] ?? cap).join(" ");
}

export function wordsForCap(cap) {
  const names = [cap, ...(KEY_WORDS[cap] ?? [])];
  return names
    .flatMap(name => [name, ...name.split(" ")])
    .map(word => word.toLowerCase());
}
