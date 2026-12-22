import assert from "node:assert/strict";
import { test } from "node:test";
import * as photo from "./photo_fixtures.mjs";

const { removeLocation } = await import(
  "chrome://browser/content/meliodasshelf/photoLocation.mjs"
);

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description
 exif:GPSLatitude="51,30.7N" exif:GPSVersionID="2.3.0.0" photoshop:City='Porto > Gaia'
 tiff:Orientation="6"><photoshop:Country>Portugal</photoshop:Country>
<Iptc4xmpExt:LocationShown><rdf:Bag><rdf:li Iptc4xmpExt:City="Braga"/></rdf:Bag></Iptc4xmpExt:LocationShown>
<dc:title>Harbour</dc:title></rdf:Description></rdf:RDF></x:xmpmeta>`;
const PLACES = ["51,30.7N", "Porto", "Portugal", "Braga"];

const latitudeBytes = isLittle =>
  photo.gpsTiff(isLittle).subarray(-24);

function cleaned(original) {
  const bytes = original.slice();
  const changed = removeLocation(bytes);
  assert.equal(bytes.length, original.length);
  return { bytes, changed };
}

function has(bytes, part) {
  return Buffer.from(bytes).includes(Buffer.from(part));
}

for (const isLittle of [true, false]) {
  test(`GPS goes and the rest stays, little endian ${isLittle}`, () => {
    const original = photo.jpeg(photo.exifSegment(photo.gpsTiff(isLittle)));

    const { bytes, changed } = cleaned(original);

    assert.ok(changed);
    assert.ok(!has(bytes, latitudeBytes(isLittle)));
    const start = photo.indexIn(original, "Exif\0\0") + 6;
    const end = start + photo.gpsTiff(isLittle).length;
    assert.deepEqual(bytes.subarray(0, start + 8), original.subarray(0, start + 8));
    assert.deepEqual(bytes.subarray(end), original.subarray(end));
    const onlyOrientation = photo.tiff({
      isLittle,
      directories: [{ entries: [photo.ORIENTATION] }],
    });
    assert.deepEqual(
      bytes.subarray(start, start + onlyOrientation.length),
      onlyOrientation
    );
    assert.ok(!removeLocation(bytes));
  });
}

test("a photo without a place is left alone", () => {
  const versionOnly = { entries: [{ tag: 0, type: 1, values: [2, 3, 0, 0] }] };
  const originals = [
    photo.jpeg(),
    photo.jpeg(photo.exifSegment(photo.gpsTiff(true, versionOnly))),
    photo.jpeg(photo.xmpSegment('<a exif:GPSVersionID="2.3" photoshop:City=""/>')),
    photo.jpeg(photo.photoshopSegment([[5, "Harbour"]])),
  ];
  for (const original of originals) {
    const { bytes, changed } = cleaned(original);
    assert.ok(!changed);
    assert.deepEqual(bytes, original);
  }
});

test("place names leave XMP and other properties stay", () => {
  const { bytes, changed } = cleaned(photo.jpeg(photo.xmpSegment(XMP)));

  assert.ok(changed);
  PLACES.forEach(place => assert.ok(!has(bytes, place), place));
  assert.ok(!has(bytes, "GPS"));
  assert.ok(has(bytes, "<dc:title>Harbour</dc:title>"));
  assert.ok(has(bytes, 'tiff:Orientation="6"'));
  assert.ok(has(bytes, "</rdf:Description></rdf:RDF></x:xmpmeta>"));
});

test("extended XMP split in the middle of a name is cleaned", () => {
  const segments = photo.extendedXmpSegments(XMP, 40);

  const { bytes, changed } = cleaned(photo.jpeg(...segments));

  assert.ok(changed);
  const kept = Buffer.from(bytes).toString("latin1");
  assert.ok(!kept.includes("Portu") && !kept.includes("Braga"));
});

test("IPTC place fields are blanked", () => {
  const original = photo.jpeg(
    photo.photoshopSegment([[5, "Harbour"], [90, "Porto"], [101, "Portugal"]])
  );

  const { bytes, changed } = cleaned(original);

  assert.ok(changed && has(bytes, "Harbour"));
  assert.ok(!has(bytes, "Porto") && !has(bytes, "Portugal"));
});

test("a second image listed in MPF is cleaned too", () => {
  const second = photo.jpeg(photo.exifSegment(photo.gpsTiff(false)));

  const { bytes, changed } = cleaned(photo.withSecondImage(second));

  assert.ok(changed);
  assert.ok(!has(bytes, latitudeBytes(true)));
  assert.ok(!has(bytes, latitudeBytes(false)));
});

test("a GPS block inside the thumbnail is cleaned", () => {
  const thumbnail = photo.jpeg(photo.exifSegment(photo.gpsTiff()));
  const block = photo.tiff({
    directories: [
      { entries: [photo.ORIENTATION], next: 1 },
      {
        entries: [
          { tag: 0x0201, type: 4, values: [0] },
          { tag: 0x0202, type: 4, values: [thumbnail.length] },
        ],
      },
    ],
  });
  const offsetField = block.length - 4 - 12 - 4;
  new DataView(block.buffer).setUint32(offsetField, block.length, true);

  const { bytes, changed } = cleaned(
    photo.jpeg(photo.exifSegment(photo.join(block, thumbnail)))
  );

  assert.ok(changed && !has(bytes, latitudeBytes(true)));
});

test("the place in an appended video is removed", () => {
  const video = photo.join(
    [0, 0, 0, 8], photo.text("ftyp"),
    [0, 0, 0, 30], photo.text("\xa9xyz"),
    [0, 18, 0x15, 0xc7], photo.text("+41.1500-008.6100/")
  );
  const original = photo.join(photo.jpeg(), video);

  const { bytes, changed } = cleaned(original);

  assert.ok(changed && !has(bytes, "+41.15") && has(bytes, "free"));
});

test("broken or doubtful files are refused", () => {
  const good = photo.jpeg(photo.exifSegment(photo.gpsTiff()));
  const at = photo.indexIn(good, "Exif\0\0") + 6;
  const broken = change => {
    const bytes = good.slice();
    change(new DataView(bytes.buffer));
    return bytes;
  };
  const withLoop = photo.jpeg(photo.exifSegment(
    photo.tiff({ directories: [{ entries: [photo.ORIENTATION], next: 0 }] })
  ));
  const doubtful = [
    good.subarray(0, at + 20),
    good.subarray(0, good.length - 2),
    broken(view => view.setUint32(at + 4, 0xfffffff0, true)),
    broken(view => view.setUint16(at + 8, 0xffff, true)),
    broken(view => view.setUint16(at - 8, 0xffff)),
    broken(view => view.setUint16(at + 12, 99, true)),
    withLoop,
    photo.jpeg(photo.xmpSegment('<photoshop:City>Porto')),
    photo.jpeg(photo.xmpSegment('<a photoshop:City="Porto"/>\0x')),
    photo.withSecondImage(photo.jpeg(), 3),
    photo.join(photo.jpeg(), photo.exifSegment(photo.gpsTiff())),
    photo.join(photo.jpeg(), photo.text("\xff\xd8\xffjunk".repeat(1000))),
    photo.text("\x89PNG not a jpeg"),
  ];
  doubtful.forEach((bytes, index) =>
    assert.throws(() => removeLocation(bytes.slice()), `case ${index}`)
  );
});

test("random damage never hangs or changes the length", () => {
  const original = photo.withSecondImage(
    photo.jpeg(photo.xmpSegment(XMP), photo.photoshopSegment([[90, "Porto"]]))
  );
  let seed = 1;
  const random = limit => (seed = (seed * 48271) % 2147483647) % limit;
  for (let round = 0; round < 3000; round++) {
    const bytes = original.slice();
    for (let flip = 0; flip < 1 + random(4); flip++) {
      bytes[random(bytes.length)] = random(256);
    }
    try {
      removeLocation(bytes);
    } catch (error) {
      assert.ok(error.constructor.name !== "TypeError", error.stack);
    }
    assert.equal(bytes.length, original.length);
  }
});

test("long runs of zero bytes in XMP are handled quickly", () => {
  const zeros = "\0".repeat(3_000_000) + "x";
  const original = photo.jpeg(...photo.extendedXmpSegments(zeros, 60_000));
  const started = performance.now();

  assert.throws(() => removeLocation(original));

  assert.ok(performance.now() - started < 1000);
});

test("XMP outside a segment that was read is refused", () => {
  const stray = photo.text('<x:xmpmeta photoshop:City="Porto"/>');
  const originals = [
    photo.join(photo.jpeg(), stray),
    photo.jpeg(photo.segment(0xfe, stray)),
    photo.jpeg(photo.segment(0xe1, "http://ns.adobe.com/xap/9/\0", stray)),
  ];

  for (const original of originals) {
    assert.throws(() => removeLocation(original));
  }
});
