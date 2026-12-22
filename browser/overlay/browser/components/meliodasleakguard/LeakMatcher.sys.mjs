import {
  hashesOf,
  hexOf,
} from "moz-src:///browser/components/meliodasleakguard/ValueHashes.sys.mjs";

const HEX_HASH = /(?<![0-9a-f])[0-9a-f]{32,128}(?![0-9a-f])/gi;
const BASE64_HASH = /(?<![\w+/-])[\w+/-]{22,86}(?![\w+/-])={0,2}/g;
const BASE64_HASH_LENGTHS = [22, 27, 43, 64, 86];
const patternsByEntry = new WeakMap();

function binaryText(text) {
  return String.fromCharCode(...new TextEncoder().encode(text));
}

function base64Needles(binary) {
  return [0, 1, 2].flatMap(offset => {
    const padded = btoa("\0".repeat(offset) + binary);
    const start = Math.ceil((offset * 8) / 6);
    const end = Math.floor(((offset + binary.length) * 8) / 6);
    const needle = padded.slice(start, end);
    return [needle, needle.replaceAll("+", "-").replaceAll("/", "_")];
  });
}

function readableForms({ kind, value }) {
  switch (kind) {
    case "email":
      return [value.trim().toLowerCase()];
    case "phone":
    case "card":
      return [value.trim(), value.replace(/\D/g, "").replace(/^0+/, "")];
    default:
      return [value, JSON.stringify(value).slice(1, -1)];
  }
}

function encodedForms(entry) {
  return entry.kind === "email"
    ? [entry.value.trim(), ...readableForms(entry)]
    : readableForms(entry);
}

function patternsOf(entry) {
  if (!patternsByEntry.has(entry)) {
    const encoded = encodedForms(entry).map(binaryText);
    patternsByEntry.set(entry, {
      readable: new Set(readableForms(entry)),
      base64: new Set(encoded.flatMap(base64Needles)),
      hex: new Set(encoded.map(hexOf)),
      hashes: hashesOf(entry),
    });
  }
  return patternsByEntry.get(entry);
}

function includesAny(text, needles) {
  return needles.values().some(needle => text.includes(needle));
}

function hashFromBase64(token) {
  const unpadded = token.replace(/=+$/, "");
  if (!BASE64_HASH_LENGTHS.includes(unpadded.length)) {
    return null;
  }
  try {
    return hexOf(atob(unpadded.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    return null;
  }
}

function hashesIn(text) {
  const hex = (text.match(HEX_HASH) ?? []).map(hash => hash.toLowerCase());
  const base64 = (text.match(BASE64_HASH) ?? []).map(hashFromBase64);
  return new Set([...hex, ...base64.filter(Boolean)]);
}

export class OutgoingMatcher {
  constructor(texts) {
    this.texts = texts.map(text => ({ text, lower: text.toLowerCase() }));
  }

  get hashes() {
    this.foundHashes ??= new Set(
      this.texts.flatMap(({ text }) => [...hashesIn(text)])
    );
    return this.foundHashes;
  }

  hasReadable(entry) {
    const { readable, base64, hex } = patternsOf(entry);
    const ignoresCase = entry.kind === "email";
    return this.texts.some(
      ({ text, lower }) =>
        includesAny(ignoresCase ? lower : text, readable) ||
        includesAny(text, base64) ||
        includesAny(lower, hex)
    );
  }

  hasHash(entry) {
    return !patternsOf(entry).hashes.isDisjointFrom(this.hashes);
  }
}
