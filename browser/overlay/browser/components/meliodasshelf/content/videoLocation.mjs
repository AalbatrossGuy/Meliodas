import { require } from "chrome://browser/content/meliodasshelf/exifLocation.mjs";
import { indexOfText } from "chrome://browser/content/meliodasshelf/jpegSegments.mjs";

const PLACE_BOX = "\xa9xyz";
const UNREAD_PLACE_MARKS = ["com.apple.quicktime.location", "loci"];
const EMPTY_BOX = "free";
const MAX_BOX = 256;

function removeBox(bytes, typeAt) {
  const sizeAt = typeAt - 4;
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(sizeAt);
  require(size >= 8 && size <= MAX_BOX, "odd location box");
  require(sizeAt + size <= bytes.length, "location box cut off");
  Array.from(EMPTY_BOX).forEach((letter, index) => {
    bytes[typeAt + index] = letter.charCodeAt(0);
  });
  bytes.fill(0, typeAt + 4, sizeAt + size);
}

export function removeVideoLocation(bytes, from) {
  const video = indexOfText(bytes, "ftyp", from);
  if (video < 0) {
    return false;
  }
  for (const mark of UNREAD_PLACE_MARKS) {
    require(indexOfText(bytes, mark, video) < 0, "unread video location");
  }
  let changed = false;
  for (
    let at = indexOfText(bytes, PLACE_BOX, video);
    at >= 0;
    at = indexOfText(bytes, PLACE_BOX, at + 1)
  ) {
    removeBox(bytes, at);
    changed = true;
  }
  return changed;
}
