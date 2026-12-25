export const KEYBIND_GROUP_NAMES = [
  "tabs",
  "windows",
  "navigation",
  "search",
  "page",
  "library",
  "tools",
  "extensions",
  "editing",
  "developer",
];

export const TOOLBAR_GROUP = "keybindsToolbar";

export const keybindGroupId = name => `keybinds-${name}`;

export const KEYBIND_GROUP_IDS = [
  TOOLBAR_GROUP,
  ...KEYBIND_GROUP_NAMES.map(keybindGroupId),
];
