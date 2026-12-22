const latin = text => Uint8Array.from(text, letter => letter.charCodeAt(0));
export const join = (...parts) =>
  Uint8Array.from(parts.flatMap(part => Array.from(part)));

const TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
export const LATITUDE = [51, 1, 30, 1, 4242, 100];

function numberBytes(value, size, isLittle) {
  const bytes = Array.from({ length: size }, (_unused, index) =>
    Math.floor(value / 256 ** index) % 256
  );
  return isLittle ? bytes : bytes.reverse();
}

function valueBytes({ type, values }, isLittle) {
  const width = type === 5 ? 4 : TYPE_SIZES[type];
  return (values ?? [0]).flatMap(value => numberBytes(value, width, isLittle));
}

export function tiff({ isLittle = true, directories }) {
  const number = (value, size) => numberBytes(value, size, isLittle);
  const sizes = directories.map(({ entries }) =>
    entries.reduce(
      (total, entry) => {
        const size = valueBytes(entry, isLittle).length;
        return total + (size > 4 ? size : 0);
      },
      2 + entries.length * 12 + 4
    )
  );
  const offsets = sizes.map((_size, index) =>
    sizes.slice(0, index).reduce((total, size) => total + size, 8)
  );
  const blocks = directories.map(({ entries, next }, index) => {
    let outside = offsets[index] + 2 + entries.length * 12 + 4;
    const tail = [];
    const head = entries.flatMap(entry => {
      const points = entry.pointsAt !== undefined;
      const values = points ? [offsets[entry.pointsAt]] : entry.values;
      const bytes = valueBytes({ ...entry, values }, isLittle);
      const count = bytes.length / TYPE_SIZES[entry.type];
      const start = [...number(entry.tag, 2), ...number(entry.type, 2)];
      if (bytes.length <= 4) {
        const padding = Array(4 - bytes.length).fill(0);
        return [...start, ...number(count, 4), ...bytes, ...padding];
      }
      const at = entry.offset ?? outside;
      tail.push(...bytes);
      outside += bytes.length;
      return [...start, ...number(count, 4), ...number(at, 4)];
    });
    const link = next === undefined ? 0 : offsets[next];
    return [...number(entries.length, 2), ...head, ...number(link, 4), ...tail];
  });
  const header = [
    ...latin(isLittle ? "II" : "MM"),
    ...number(42, 2),
    ...number(8, 4),
  ];
  return Uint8Array.from([...header, ...blocks.flat()]);
}

export const ORIENTATION = { tag: 0x0112, type: 3, values: [6] };
const GPS_LINK = { tag: 0x8825, type: 4, pointsAt: 1 };
const PLACE = {
  entries: [
    { tag: 0, type: 1, values: [2, 3, 0, 0] },
    { tag: 1, type: 2, values: [78, 0] },
    { tag: 2, type: 5, values: LATITUDE },
  ],
};

export function gpsTiff(isLittle = true, gps = PLACE) {
  return tiff({
    isLittle,
    directories: [{ entries: [ORIENTATION, GPS_LINK] }, gps],
  });
}

export function segment(marker, ...body) {
  const content = join(...body.map(part =>
    typeof part === "string" ? latin(part) : part
  ));
  const length = content.length + 2;
  return join([0xff, marker, length >> 8, length & 0xff], content);
}

export const exifSegment = block => segment(0xe1, "Exif\0\0", block);
export const xmpSegment = text =>
  segment(0xe1, "http://ns.adobe.com/xap/1.0/\0", text);

const PICTURE = [
  0xff, 0xda, 0x00, 0x02, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9,
];

export function jpeg(...segments) {
  return join(
    [0xff, 0xd8],
    segment(0xe0, "JFIF\0\x01\x02\0\0\x01\0\x01\0\0"),
    ...segments,
    PICTURE
  );
}

export function fourBytes(value) {
  return numberBytes(value, 4, false);
}

export function extendedXmpSegments(text, pieceSize) {
  const guid = "0123456789ABCDEF0123456789ABCDEF";
  const bytes = latin(text);
  const pieces = Math.ceil(bytes.length / pieceSize);
  return Array.from({ length: pieces }, (_unused, index) =>
    segment(
      0xe1,
      "http://ns.adobe.com/xmp/extension/\0",
      guid,
      fourBytes(bytes.length),
      fourBytes(index * pieceSize),
      bytes.subarray(index * pieceSize, (index + 1) * pieceSize)
    )
  );
}

export function photoshopSegment(datasets) {
  const iptc = join(...datasets.map(([number, text]) =>
    join([0x1c, 2, number, 0, text.length], latin(text))
  ));
  const padding = iptc.length % 2 ? [0] : [];
  return segment(
    0xed,
    "Photoshop 3.0\0",
    "8BIM",
    [0x04, 0x04, 0, 0],
    fourBytes(iptc.length),
    iptc,
    padding
  );
}

export function withSecondImage(second, listedOffsetError = 0) {
  const buildFirst = offset => {
    const entries = join(
      fourBytes(0),
      fourBytes(0),
      fourBytes(0),
      fourBytes(0),
      fourBytes(0),
      fourBytes(second.length),
      fourBytes(offset),
      fourBytes(0)
    );
    const block = join(
      latin("MM"),
      [0, 42],
      fourBytes(8),
      [0, 1, 0xb0, 0x02, 0, 7],
      fourBytes(entries.length),
      fourBytes(26),
      fourBytes(0),
      entries
    );
    return jpeg(exifSegment(gpsTiff()), segment(0xe2, "MPF\0", block));
  };
  const first = buildFirst(0);
  const header = indexIn(first, "MPF\0") + 4;
  return join(buildFirst(first.length - header + listedOffsetError), second);
}

export function indexIn(bytes, text) {
  return Buffer.from(bytes).indexOf(text, 0, "latin1");
}

export const text = latin;
