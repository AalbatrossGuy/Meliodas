import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import {
  capsOf,
  modifierCaps,
} from "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs";

const FUNCTION_KEYS = Array.from({ length: 12 }, (_, index) => `F${index + 1}`);
const ARROWS = ["←", "→", "↑", "↓"];
const withKeys = (modifiers, keys) => keys.map(key => `${modifiers} ${key}`);

const WINDOW_SWITCHING = [
  "Alt F4",
  "Alt Tab",
  "Alt Shift Tab",
  "Alt Esc",
  "Alt Space",
  "Ctrl Alt Del",
  "Ctrl Alt Tab",
  "Ctrl Alt Shift Tab",
  "F10",
  "Ctrl F10",
];

const SYSTEM_SHORTCUTS = {
  macosx: [
    ...withKeys("⌘", ["Space", "Tab", "`", "F5"]),
    ...withKeys("⇧ ⌘", ["Tab", "`", "~", "Q", "3", "4", "5"]),
    ...withKeys("⌥ ⌘", ["Space", "Esc", "D"]),
    ...withKeys("⌥ ⇧ ⌘", ["Q"]),
    ...withKeys("⌃ ⌘", ["Space", "Q", "D"]),
    ...withKeys("⌃ ⇧ ⌘", ["3", "4"]),
    ...withKeys("⌃ ⌥", ["Space"]),
    ...withKeys("⌃", ["Space", ...ARROWS, ...FUNCTION_KEYS.slice(0, 8)]),
  ],
  win: [...WINDOW_SWITCHING, "Ctrl Esc", "Ctrl Shift Esc"],
  linux: [
    ...WINDOW_SWITCHING,
    ...withKeys("Alt", ["F1", "F2"]),
    ...withKeys("Ctrl Alt", [
      "Backspace",
      "L",
      "T",
      ...ARROWS,
      ...FUNCTION_KEYS,
    ]),
  ],
};
const known = new Set(SYSTEM_SHORTCUTS[AppConstants.platform]);
const HAS_WINDOWS_KEY = AppConstants.platform !== "macosx";

function pressedCap({ keyCode }, shortcut) {
  const pressed = String.fromCharCode(keyCode);
  return /^[A-Z\d]$/.test(pressed) ? pressed : capsOf(shortcut).at(-1);
}

export function isSystemShortcut(event, shortcut) {
  if (HAS_WINDOWS_KEY && event.metaKey) {
    return true;
  }
  const caps = [
    ...modifierCaps(shortcut.modifiers),
    pressedCap(event, shortcut),
  ];
  return known.has(caps.join(" "));
}
