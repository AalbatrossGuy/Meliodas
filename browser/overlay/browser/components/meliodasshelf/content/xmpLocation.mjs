import { require } from "chrome://browser/content/meliodasshelf/exifLocation.mjs";

const PLACE_NAMES = [
  /^[\w.-]+:G(?:PS|ps)(?:Dest)?(?:Latitude|Longitude|Longtitude|AreaInformation|Position)$/,
  /^photoshop:(?:City|State|Country)$/,
  /^Iptc4xmpCore:(?:Location|CountryCode)$/,
  /^[\w.-]+:Location(?:Created|Shown)$/,
  /^drone-dji:(?:Latitude|Longitude)$/,
];
const GPS_COMPANION = /^[\w.-]+:G(?:PS|ps)\w*$/;
const ATTRIBUTE = /\s([\w.-]+:[\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const OPENING_TAG = /<([\w.-]+:[\w.-]+)(?=[\s/>])/g;
const TAG_REST = /(?:[^<>"']|"[^"]*"|'[^']*')*>/y;
const CHUNK = 0x8000;
const SPACE = 0x20;

function textOf(bytes) {
  const parts = [];
  for (let at = 0; at < bytes.length; at += CHUNK) {
    parts.push(String.fromCharCode(...bytes.subarray(at, at + CHUNK)));
  }
  return parts.join("");
}

function isPlace(name) {
  return PLACE_NAMES.some(pattern => pattern.test(name));
}

function tagEnd(text, from) {
  TAG_REST.lastIndex = from;
  require(TAG_REST.test(text), "unclosed XMP tag");
  return TAG_REST.lastIndex;
}

function elementEnd(text, name, from) {
  const tags = new RegExp(`<(/?)${name.replaceAll(".", "\\.")}(?=[\\s/>])`, "g");
  tags.lastIndex = from;
  let depth = 1;
  for (let tag = tags.exec(text); tag; tag = tags.exec(text)) {
    const end = tagEnd(text, tags.lastIndex);
    const isSelfClosing = text[end - 2] === "/";
    depth += tag[1] ? -1 : Number(!isSelfClosing);
    if (!depth) {
      return { closeAt: tag.index, end };
    }
  }
  return require(false, "unclosed XMP element");
}

function attributesIn(text) {
  return Array.from(text.matchAll(ATTRIBUTE), match => ({
    name: match[1],
    from: match.index,
    to: match.index + match[0].length,
    isFilled: Boolean((match[2] ?? match[3]).trim()),
  }));
}

function elementsIn(text) {
  const elements = [];
  let coveredUntil = 0;
  for (const match of text.matchAll(OPENING_TAG)) {
    const [, name] = match;
    if (match.index < coveredUntil || !GPS_COMPANION.test(name) && !isPlace(name)) {
      continue;
    }
    const openEnd = tagEnd(text, match.index + match[0].length);
    if (text[openEnd - 2] === "/") {
      continue;
    }
    const { closeAt, end } = elementEnd(text, name, openEnd);
    const isFilled = Boolean(text.slice(openEnd, closeAt).trim());
    elements.push({ name, from: match.index, to: end, isFilled });
    coveredUntil = end;
  }
  return elements;
}

function requireUtf8(text) {
  const zeroAt = text.indexOf("\0");
  require(zeroAt < 0 || !/[^\0]/.test(text.slice(zeroAt)), "XMP is not UTF-8");
}

export function removeXmpLocation(bytes) {
  const text = textOf(bytes);
  requireUtf8(text);
  const found = [...attributesIn(text), ...elementsIn(text)];
  if (!found.some(property => property.isFilled && isPlace(property.name))) {
    return false;
  }
  found
    .filter(({ name }) => isPlace(name) || GPS_COMPANION.test(name))
    .forEach(({ from, to }) => bytes.fill(SPACE, from, to));
  return true;
}
