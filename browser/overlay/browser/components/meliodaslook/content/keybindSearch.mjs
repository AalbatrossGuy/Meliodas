const { wordsForCap } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs"
);

const MAC_SYMBOLS = /[⌘⌥⌃⇧]/g;
const BETWEEN_WORDS = /\s+|(?<=[^\s+])\+(?=\S)/;
const EXTRA_PLUS = /^\+(?=.)|(?<=.)\+$/g;

function wordsIn(query) {
  return query
    .toLowerCase()
    .replace(MAC_SYMBOLS, " $& ")
    .split(BETWEEN_WORDS)
    .filter(Boolean)
    .map(word => word.replace(EXTRA_PLUS, ""));
}

function namesKey(word, cap) {
  return wordsForCap(cap).some(
    known => known === word || (word.length > 1 && known.startsWith(word))
  );
}

function isInName(word, name) {
  return word.length > 2
    ? name.includes(word)
    : name.split(/[\s“(]+/).some(part => part.startsWith(word));
}

export function searchKeybinds(keybinds, query) {
  const words = wordsIn(query);
  const areIn = caps =>
    words.every(word => caps.some(cap => namesKey(word, cap)));
  return keybinds.filter(
    ({ caps, otherCaps = [], searchText }) =>
      [caps, ...otherCaps].some(areIn) ||
      words.every(word => isInName(word, searchText))
  );
}
