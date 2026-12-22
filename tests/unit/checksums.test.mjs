import assert from "node:assert/strict";
import { test } from "node:test";

const { fileNameIn, fingerprintsFor, loneFingerprint } = await import(
  "moz-src:///browser/components/meliodasdownloads/ChecksumText.sys.mjs"
);

const FIRST = "a".repeat(64);
const SECOND = "B".repeat(64);
const LIST = `${FIRST}  tool.tar.gz\r\n${SECOND} *./dist/other.iso\n`;

test("only the named file's fingerprint is read from a list", () => {
  assert.deepEqual(fingerprintsFor(LIST, "tool.tar.gz"), [FIRST]);
  assert.deepEqual(fingerprintsFor(LIST, "other.iso"), [SECOND.toLowerCase()]);
  assert.deepEqual(fingerprintsFor(LIST, "tool.tar"), []);
});

test("the BSD spelling is read too", () => {
  const line = `SHA256 (tool.tar.gz) = ${FIRST}`;
  assert.deepEqual(fingerprintsFor(line, "tool.tar.gz"), [FIRST]);
});

test("a file holding one fingerprint is accepted, a web page is not", () => {
  assert.deepEqual(loneFingerprint(` ${SECOND}\n`), [SECOND.toLowerCase()]);
  assert.deepEqual(loneFingerprint(`<html>${FIRST}</html>`), []);
});

test("the file name comes from the path, not the query", () => {
  const address = "https://files.example/a/My%20App.dmg?token=x.zip";
  assert.equal(fileNameIn(address), "My App.dmg");
  assert.equal(fileNameIn("not an address"), "");
});
