import {
  removeExifLocation,
  require,
} from "chrome://browser/content/meliodasshelf/exifLocation.mjs";
import { removeXmpLocation } from "chrome://browser/content/meliodasshelf/xmpLocation.mjs";

const RESOURCE_SIGNATURE = "8BIM";
const IPTC_RESOURCE = 0x0404;
const EXIF_RESOURCE = 0x0422;
const XMP_RESOURCE = 0x0424;
const DATASET_MARK = 0x1c;
const APPLICATION_RECORD = 2;
const PLACE_DATASETS = new Set([26, 27, 90, 92, 95, 100, 101]);
const SPACE = 0x20;

function isPadding(bytes, from) {
  return bytes.subarray(from).every(byte => byte === 0);
}

function removeDatasetLocation(iptc) {
  let changed = false;
  let at = 0;
  while (at < iptc.length && !isPadding(iptc, at)) {
    require(iptc[at] === DATASET_MARK && at + 5 <= iptc.length, "bad IPTC");
    const length = (iptc[at + 3] << 8) | iptc[at + 4];
    const end = at + 5 + length;
    require(length < 0x8000 && end <= iptc.length, "bad IPTC length");
    const isPlace =
      iptc[at + 1] === APPLICATION_RECORD && PLACE_DATASETS.has(iptc[at + 2]);
    const value = iptc.subarray(at + 5, end);
    if (isPlace && value.some(byte => byte !== SPACE && byte !== 0)) {
      value.fill(SPACE);
      changed = true;
    }
    at = end;
  }
  return changed;
}

const RESOURCE_CLEANERS = {
  [IPTC_RESOURCE]: removeDatasetLocation,
  [EXIF_RESOURCE]: tiff => removeExifLocation(tiff).changed,
  [XMP_RESOURCE]: removeXmpLocation,
};

function readResource(bytes, at) {
  const signature = String.fromCharCode(...bytes.subarray(at, at + 4));
  require(signature === RESOURCE_SIGNATURE && at + 12 <= bytes.length, "8BIM");
  const id = (bytes[at + 4] << 8) | bytes[at + 5];
  const nameLength = bytes[at + 6] + 1;
  const sizeAt = at + 6 + nameLength + (nameLength % 2);
  require(sizeAt + 4 <= bytes.length, "8BIM name too long");
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(sizeAt);
  const end = sizeAt + 4 + size;
  require(end <= bytes.length, "8BIM size too long");
  return { id, data: bytes.subarray(sizeAt + 4, end), next: end + (size % 2) };
}

export function removePhotoshopLocation(resources) {
  let changed = false;
  let at = 0;
  while (at < resources.length && !isPadding(resources, at)) {
    const { id, data, next } = readResource(resources, at);
    changed = Boolean(RESOURCE_CLEANERS[id]?.(data)) || changed;
    at = next;
  }
  return changed;
}
