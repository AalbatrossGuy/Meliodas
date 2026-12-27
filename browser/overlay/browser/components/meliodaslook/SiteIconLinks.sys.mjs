export const SHARP_SIZE = 88;

const TOUCH_ICON_SIZE = 180;
const PLAIN_ICON_SIZE = 32;
const MOST_LINKS = 6;
const HIDDEN_PARTS =
  /<!--[\s\S]*?-->|<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi;
const HEAD_TAG = /<(link|base)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function readable(text) {
  return text.replace(/&(?:amp|#38);/gi, "&").trim();
}

function attributesOf(text) {
  const attributes = {};
  for (const [, name, ...values] of text.matchAll(ATTRIBUTE)) {
    const value = values.find(each => each !== undefined) ?? "";
    attributes[name.toLowerCase()] ??= readable(value);
  }
  return attributes;
}

function largestSize(sizes = "") {
  const widths = sizes.match(/\d+(?=x\d)/gi) ?? [];
  return Math.max(0, ...widths.map(Number));
}

function iconFrom({ rel = "", href, sizes, type = "", media }, base) {
  const kinds = rel.toLowerCase().split(/\s+/);
  const isTouchIcon = kinds.some(kind => kind.startsWith("apple-touch-icon"));
  const address = URL.parse(href || "", base)?.href ?? "";
  if (!(isTouchIcon || kinds.includes("icon")) || !/^(https?|data):/.test(address)) {
    return null;
  }
  const usualSize = isTouchIcon ? TOUCH_ICON_SIZE : PLAIN_ICON_SIZE;
  return {
    address,
    isTouchIcon,
    isDrawing: type.includes("svg") || /\.svg(?:$|[?#])/i.test(address),
    isForOneTheme: Boolean(media),
    size: largestSize(sizes) || usualSize,
  };
}

function rank({ size, isTouchIcon, isDrawing, isForOneTheme }) {
  if (isForOneTheme) {
    return 4;
  }
  if (isDrawing) {
    return 2;
  }
  if (size < SHARP_SIZE) {
    return 3;
  }
  return isTouchIcon ? 0 : 1;
}

function compareIcons(first, second) {
  const byRank = rank(first) - rank(second);
  const isSmall = first.size < SHARP_SIZE;
  const bySize = first.size - second.size;
  return byRank || (isSmall ? -bySize : bySize);
}

export function iconLinks(html, pageAddress) {
  const tags = [...html.replace(HIDDEN_PARTS, "").matchAll(HEAD_TAG)].map(
    ([, name, text]) => ({
      name: name.toLowerCase(),
      attributes: attributesOf(text),
    })
  );
  const base = tags.find(
    ({ name, attributes }) => name === "base" && attributes.href
  );
  const baseAddress =
    URL.parse(base?.attributes.href ?? "", pageAddress)?.href ?? pageAddress;
  const icons = tags
    .filter(({ name }) => name === "link")
    .map(({ attributes }) => iconFrom(attributes, baseAddress))
    .filter(Boolean)
    .toSorted(compareIcons)
    .map(({ address }) => address);
  return [...new Set(icons)].slice(0, MOST_LINKS);
}
