const LOCATION_TAG = 0x8825;
const DETAILS_MARKER = 0xe1;
const PICTURE_MARKER = 0xda;
const DETAILS_START = 10;
const ENTRY_BYTES = 12;

function listsLocation(view, start) {
  const isLittleEndian = view.getUint16(start) === 0x4949;
  const list = start + view.getUint32(start + 4, isLittleEndian);
  const count = view.getUint16(list, isLittleEndian);
  for (let index = 0; index < count; index++) {
    const entry = list + 2 + index * ENTRY_BYTES;
    if (view.getUint16(entry, isLittleEndian) === LOCATION_TAG) {
      return true;
    }
  }
  return false;
}

export function hasLocation(buffer) {
  const view = new DataView(buffer);
  let position = 2;
  while (position + 4 < view.byteLength) {
    const marker = view.getUint8(position + 1);
    if (marker === PICTURE_MARKER) {
      return false;
    }
    if (marker === DETAILS_MARKER && listsLocation(view, position + DETAILS_START)) {
      return true;
    }
    position += 2 + view.getUint16(position + 2);
  }
  return false;
}
