const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
const UTF8_TYPE = 129;
const EXIF_POINTER = 0x8769;
const INTEROP_POINTER = 0xa005;
const GPS_POINTER = 0x8825;
const THUMBNAIL_AT = 0x0201;
const THUMBNAIL_LENGTH = 0x0202;
const PLACE_TAGS = new Set([2, 4, 20, 22, 28]);
const HEADER_SIZE = 8;
const ENTRY_SIZE = 12;
const MAX_ENTRIES = 1000;
const MAX_IFDS = 16;

export class DoubtfulPhoto extends Error {}

export function require(isTrue, reason) {
  if (!isTrue) {
    throw new DoubtfulPhoto(reason);
  }
}

function tiffReader(tiff) {
  require(tiff.length >= HEADER_SIZE, "short TIFF header");
  const order = String.fromCharCode(tiff[0], tiff[1]);
  require(order === "II" || order === "MM", "unknown byte order");
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.length);
  const isLittle = order === "II";
  const u16 = at => view.getUint16(at, isLittle);
  require(u16(2) === 42, "not a TIFF header");
  return {
    tiff,
    u16,
    u32: at => view.getUint32(at, isLittle),
    setU16: (at, value) => view.setUint16(at, value, isLittle),
  };
}

function readEntry(reader, at) {
  const type = reader.u16(at + 2);
  const sizeOfValue = type === UTF8_TYPE ? 1 : TYPE_SIZES[type];
  require(sizeOfValue, "unknown value type");
  const count = reader.u32(at + 4);
  const size = sizeOfValue * count;
  const valueAt = size > 4 ? reader.u32(at + 8) : at + 8;
  require(valueAt + size <= reader.tiff.length, "value outside the block");
  return { at, tag: reader.u16(at), type, size, valueAt };
}

function readIfd(reader, at) {
  const length = reader.tiff.length;
  require(at >= HEADER_SIZE && at + 2 <= length, "directory outside");
  const count = reader.u16(at);
  require(count <= MAX_ENTRIES, "too many entries");
  const entriesEnd = at + 2 + count * ENTRY_SIZE;
  require(entriesEnd <= length, "directory cut off");
  const hasNext = entriesEnd + 4 <= length;
  const entries = Array.from({ length: count }, (_unused, index) =>
    readEntry(reader, at + 2 + index * ENTRY_SIZE)
  );
  return {
    at,
    end: hasNext ? entriesEnd + 4 : entriesEnd,
    next: hasNext ? reader.u32(entriesEnd) : 0,
    entries,
  };
}

function rangesOf(ifd) {
  const outside = ifd.entries
    .filter(entry => entry.size > 4)
    .map(entry => [entry.valueAt, entry.valueAt + entry.size]);
  return [[ifd.at, ifd.end], ...outside];
}

function numberIn(reader, entry) {
  return entry.type === 3
    ? reader.u16(entry.valueAt)
    : reader.u32(entry.valueAt);
}

function collectDirectories(reader) {
  const queue = [{ at: reader.u32(4), isMain: true }];
  const seen = new Set();
  const found = { claimed: [[0, HEADER_SIZE]], pointers: [], thumbnails: [] };
  while (queue.length) {
    const { at, isMain } = queue.shift();
    require(!seen.has(at) && seen.size < MAX_IFDS, "directory loop");
    seen.add(at);
    const ifd = readIfd(reader, at);
    found.claimed.push(...rangesOf(ifd));
    collectLinks(reader, ifd, queue, found);
    if (isMain && ifd.next) {
      queue.push({ at: ifd.next, isMain: true });
    }
  }
  return found;
}

function collectLinks(reader, ifd, queue, found) {
  const byTag = new Map(ifd.entries.map(entry => [entry.tag, entry]));
  for (const tag of [EXIF_POINTER, INTEROP_POINTER]) {
    const at = byTag.has(tag) && numberIn(reader, byTag.get(tag));
    if (at) {
      queue.push({ at, isMain: false });
    }
  }
  ifd.entries.forEach((entry, index) => {
    if (entry.tag === GPS_POINTER) {
      found.pointers.push({ ifd, index, gpsAt: numberIn(reader, entry) });
    }
  });
  if (byTag.has(THUMBNAIL_AT) && byTag.has(THUMBNAIL_LENGTH)) {
    const from = numberIn(reader, byTag.get(THUMBNAIL_AT));
    const to = from + numberIn(reader, byTag.get(THUMBNAIL_LENGTH));
    require(to <= reader.tiff.length, "thumbnail outside the block");
    require(!found.thumbnails.length, "more than one thumbnail");
    found.claimed.push([from, to]);
    found.thumbnails.push(reader.tiff.subarray(from, to));
  }
}

function removeEntry(reader, ifd, index) {
  const from = ifd.at + 2 + index * ENTRY_SIZE;
  reader.tiff.copyWithin(from, from + ENTRY_SIZE, ifd.end);
  reader.tiff.fill(0, ifd.end - ENTRY_SIZE, ifd.end);
  reader.setU16(ifd.at, reader.u16(ifd.at) - 1);
  ifd.end -= ENTRY_SIZE;
}

function placeDirectory(reader, gpsAt) {
  const gps = readIfd(reader, gpsAt);
  return gps.entries.some(entry => PLACE_TAGS.has(entry.tag)) ? gps : null;
}

function overlaps([from, to], claimed) {
  return claimed.some(([start, end]) => from < end && start < to);
}

export function removeExifLocation(tiff) {
  const reader = tiffReader(tiff);
  const { claimed, pointers, thumbnails } = collectDirectories(reader);
  const places = pointers
    .map(pointer => ({ ...pointer, gps: placeDirectory(reader, pointer.gpsAt) }))
    .filter(pointer => pointer.gps);
  const doomed = places.flatMap(place => rangesOf(place.gps));
  require(!doomed.some(range => overlaps(range, claimed)), "shared GPS data");
  doomed.forEach(([from, to]) => tiff.fill(0, from, to));
  places
    .toReversed()
    .forEach(place => removeEntry(reader, place.ifd, place.index));
  return { changed: places.length > 0, thumbnails };
}
