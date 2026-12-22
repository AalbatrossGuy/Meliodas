import {
  fileNameIn,
  fingerprintsFor,
  loneFingerprint,
} from "moz-src:///browser/components/meliodasdownloads/ChecksumText.sys.mjs";
import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";

const LIST_NAMES = [
  "SHA256SUMS",
  "SHA256SUMS.txt",
  "sha256sums.txt",
  "SHASUMS256.txt",
];
const MAX_LIST_BYTES = 1024 * 1024;

async function fingerprintsAt(listAddress, fileName, isPrivate) {
  const record = await requestRecord(listAddress, {
    isPrivate,
    followsRedirects: false,
    maxBytes: MAX_LIST_BYTES,
  });
  if (!record?.isFound) {
    return [];
  }
  const text = textOf(record);
  const listed = fingerprintsFor(text, fileName);
  const isForOneFile = listAddress.endsWith(".sha256");
  return listed.length || !isForOneFile ? listed : loneFingerprint(text);
}

function listAddresses(address) {
  const { origin, pathname } = new URL(address);
  const fileAddress = origin + pathname;
  return [
    `${fileAddress}.sha256`,
    ...LIST_NAMES.map(name => new URL(name, fileAddress).href),
  ];
}

export async function checkSiteChecksums({ sha256, addresses, isPrivate }) {
  const address = addresses.at(-1);
  if (!address.startsWith("https://")) {
    return null;
  }
  const fileName = fileNameIn(address);
  const found = await Promise.all(
    listAddresses(address).map(listAddress =>
      fingerprintsAt(listAddress, fileName, isPrivate)
    )
  );
  const listed = new Set(found.flat());
  return listed.size === 1 && !listed.has(sha256) ? "mismatch" : null;
}
