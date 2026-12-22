import {
  removeExifLocation,
  require,
} from "chrome://browser/content/meliodasshelf/exifLocation.mjs";
import { removePhotoshopLocation } from "chrome://browser/content/meliodasshelf/iptcLocation.mjs";
import {
  indexOfText,
  isJpeg,
  readImage,
  startsWith,
} from "chrome://browser/content/meliodasshelf/jpegSegments.mjs";
import { removeVideoLocation } from "chrome://browser/content/meliodasshelf/videoLocation.mjs";
import { removeXmpLocation } from "chrome://browser/content/meliodasshelf/xmpLocation.mjs";

const APP1 = 0xe1;
const APP2 = 0xe2;
const APP13 = 0xed;
const EXIF_HEADER = "Exif\0\0";
const XMP_HEADER = "http://ns.adobe.com/xap/1.0/\0";
const XMP_START = "<x:xmpmeta";
const EXTENDED_HEADER = "http://ns.adobe.com/xmp/extension/\0";
const PHOTOSHOP_HEADER = "Photoshop 3.0\0";
const MPF_HEADER = "MPF\0";
const GUID_LENGTH = 32;
const MPF_ENTRIES_TAG = 0xb002;
const MAX_IMAGES = 32;
const MAX_FALSE_STARTS = 256;

export { isJpeg };

function removeExif(tiff) {
  const { changed, thumbnails } = removeExifLocation(tiff);
  const thumbnailChanges = thumbnails.filter(isJpeg).map(removeLocation);
  return changed || thumbnailChanges.includes(true);
}

function extendedPart(body) {
  const header = GUID_LENGTH + 8;
  require(body.length >= header, "short extended XMP");
  const view = new DataView(body.buffer, body.byteOffset);
  return {
    guid: String.fromCharCode(...body.subarray(0, GUID_LENGTH)),
    total: view.getUint32(GUID_LENGTH),
    offset: view.getUint32(GUID_LENGTH + 4),
    bytes: body.subarray(header),
  };
}

function removeAcross(pieces, remove) {
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const joined = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    joined.set(piece, at);
    at += piece.length;
  }
  if (!remove(joined)) {
    return false;
  }
  at = 0;
  for (const piece of pieces) {
    piece.set(joined.subarray(at, at + piece.length));
    at += piece.length;
  }
  return true;
}

function removeExtendedXmp(parts) {
  const byGuid = Map.groupBy(parts, part => part.guid);
  const changes = Array.from(byGuid.values(), group => {
    group.sort((first, second) => first.offset - second.offset);
    let expected = 0;
    for (const part of group) {
      require(part.offset === expected, "extended XMP has a gap");
      expected += part.bytes.length;
    }
    require(expected === group[0].total, "extended XMP is incomplete");
    return removeAcross(
      group.map(part => part.bytes),
      removeXmpLocation
    );
  });
  return changes.includes(true);
}

function mpfImages(tiff, base) {
  require(tiff.length >= 8, "short MPF");
  const isLittle = tiff[0] === 0x49;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.length);
  const directory = view.getUint32(4, isLittle);
  require(directory + 2 <= tiff.length, "MPF directory outside");
  const count = view.getUint16(directory, isLittle);
  require(directory + 2 + count * 12 <= tiff.length, "MPF directory cut off");
  for (let index = 0; index < count; index++) {
    const at = directory + 2 + index * 12;
    if (view.getUint16(at, isLittle) !== MPF_ENTRIES_TAG) {
      continue;
    }
    const size = view.getUint32(at + 4, isLittle);
    const entries = view.getUint32(at + 8, isLittle);
    require(entries + size <= tiff.length, "MPF entries outside");
    return Array.from({ length: Math.floor(size / 16) }, (_unused, image) =>
      view.getUint32(entries + image * 16 + 8, isLittle)
    )
      .filter(offset => offset !== 0)
      .map(offset => base + offset);
  }
  return [];
}

function readSegment(bytes, { marker, from, to }, found) {
  const body = bytes.subarray(from, to);
  const after = header => body.subarray(header.length);
  if (marker === APP1 && startsWith(body, EXIF_HEADER)) {
    found.changes.push(removeExif(after(EXIF_HEADER)));
  } else if (marker === APP1 && startsWith(body, XMP_HEADER)) {
    found.changes.push(removeXmpLocation(after(XMP_HEADER)));
  } else if (marker === APP1 && startsWith(body, EXTENDED_HEADER)) {
    found.extended.push(extendedPart(after(EXTENDED_HEADER)));
  } else if (marker === APP13 && startsWith(body, PHOTOSHOP_HEADER)) {
    found.photoshop.push(after(PHOTOSHOP_HEADER));
  } else if (marker === APP2 && startsWith(body, MPF_HEADER)) {
    found.listed.push(...mpfImages(after(MPF_HEADER), from + MPF_HEADER.length));
    return;
  } else {
    return;
  }
  found.read.push([from, to]);
}

function removeFromImage(bytes, image, listed, read) {
  const found = { changes: [], extended: [], photoshop: [], listed, read };
  image.segments.forEach(segment => readSegment(bytes, segment, found));
  found.changes.push(removeExtendedXmp(found.extended));
  if (found.photoshop.length) {
    found.changes.push(removeAcross(found.photoshop, removePhotoshopLocation));
  }
  return found.changes.includes(true);
}

function laterImage(bytes, from, falseStarts) {
  for (
    let at = indexOfText(bytes, "\xff\xd8\xff", from);
    at >= 0;
    at = indexOfText(bytes, "\xff\xd8\xff", at + 1)
  ) {
    try {
      return readImage(bytes, at);
    } catch {
      falseStarts.count++;
      require(falseStarts.count <= MAX_FALSE_STARTS, "too much to search");
    }
  }
  return null;
}

function imagesIn(bytes) {
  const images = [readImage(bytes, 0)];
  const falseStarts = { count: 0 };
  let next = laterImage(bytes, images[0].end, falseStarts);
  while (next) {
    require(images.length < MAX_IMAGES, "too many images");
    images.push(next);
    next = laterImage(bytes, next.end, falseStarts);
  }
  return images;
}

function requireNoUnreadExif(bytes, images) {
  for (
    let at = indexOfText(bytes, EXIF_HEADER, images[0].end);
    at >= 0;
    at = indexOfText(bytes, EXIF_HEADER, at + 1)
  ) {
    const order = at + EXIF_HEADER.length;
    const isTiff =
      startsWith(bytes, "II*\0", order) || startsWith(bytes, "MM\0*", order);
    const isRead = images.some(image => at >= image.start && at < image.end);
    require(!isTiff || isRead, "unread EXIF after the photo");
  }
}

function requireNoUnreadXmp(bytes, read) {
  for (
    let at = indexOfText(bytes, XMP_START);
    at >= 0;
    at = indexOfText(bytes, XMP_START, at + 1)
  ) {
    const isRead = read.some(([from, to]) => at >= from && at < to);
    require(isRead, "unread XMP");
  }
}

export function removeLocation(bytes) {
  require(isJpeg(bytes), "not a JPEG");
  const images = imagesIn(bytes);
  requireNoUnreadExif(bytes, images);
  const listed = [];
  const read = [];
  const changes = images.map(image =>
    removeFromImage(bytes, image, listed, read)
  );
  requireNoUnreadXmp(bytes, read);
  const starts = new Set(images.map(image => image.start));
  require(listed.every(start => starts.has(start)), "listed image not found");
  changes.push(removeVideoLocation(bytes, images.at(-1).end));
  return changes.includes(true);
}
