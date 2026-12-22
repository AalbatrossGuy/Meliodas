import { require } from "chrome://browser/content/meliodasshelf/exifLocation.mjs";

const START_OF_IMAGE = 0xd8;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;
const MAX_SEGMENTS = 20000;

export function isJpeg(bytes) {
  return bytes[0] === 0xff && bytes[1] === START_OF_IMAGE && bytes[2] === 0xff;
}

export function indexOfText(bytes, text, from = 0) {
  const first = text.charCodeAt(0);
  for (
    let at = bytes.indexOf(first, from);
    at >= 0;
    at = bytes.indexOf(first, at + 1)
  ) {
    if (startsWith(bytes, text, at)) {
      return at;
    }
  }
  return -1;
}

export function startsWith(bytes, text, at = 0) {
  if (at + text.length > bytes.length) {
    return false;
  }
  for (let index = 0; index < text.length; index++) {
    if (bytes[at + index] !== text.charCodeAt(index)) {
      return false;
    }
  }
  return true;
}

function isInsideScan(marker) {
  return marker === 0 || (marker >= 0xd0 && marker <= 0xd7);
}

function scanEnd(bytes, from) {
  let at = bytes.indexOf(0xff, from);
  while (at >= 0 && at + 1 < bytes.length) {
    const marker = bytes[at + 1];
    if (marker !== 0xff && !isInsideScan(marker)) {
      return at;
    }
    at = bytes.indexOf(0xff, at + (marker === 0xff ? 1 : 2));
  }
  return require(false, "image data cut off");
}

function isStandalone(marker) {
  return marker === 0x01 || (marker >= 0xd0 && marker <= START_OF_IMAGE);
}

export function readImage(bytes, start) {
  const segments = [];
  let at = start + 2;
  for (let step = 0; step < MAX_SEGMENTS; step++) {
    require(at + 1 < bytes.length && bytes[at] === 0xff, "marker expected");
    const marker = bytes[at + 1];
    if (marker === END_OF_IMAGE) {
      return { start, end: at + 2, segments };
    }
    if (marker === 0xff || isStandalone(marker)) {
      at += marker === 0xff ? 1 : 2;
      continue;
    }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const end = at + 2 + length;
    require(length >= 2 && end <= bytes.length, "segment too long");
    segments.push({ marker, from: at + 4, to: end });
    at = marker === START_OF_SCAN ? scanEnd(bytes, end) : end;
  }
  return require(false, "too many segments");
}
