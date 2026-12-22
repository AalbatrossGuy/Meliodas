import {
  fileNameIn,
  fingerprintsFor,
} from "moz-src:///browser/components/meliodasdownloads/ChecksumText.sys.mjs";
import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";
import { isSignedByAny } from "moz-src:///browser/components/meliodasdownloads/SignedLists.sys.mjs";
import {
  DEBIAN_KEYS,
  FIREFOX_KEYS,
  UBUNTU_KEYS,
} from "moz-src:///browser/components/meliodasdownloads/TrustedKeys.sys.mjs";

const UBUNTU_FILE =
  /^(?<edition>[a-z-]*ubuntu[a-z-]*?)-(?<version>\d\d\.\d\d)(?<update>(?:\.\d+)*)-.+\.(?:iso|img|img\.xz)$/;
const DEBIAN_FILE =
  /^debian-(?<live>live-)?(?:mac-|edu-)?(?<version>\d+\.\d+\.\d+)-(?<processor>[a-z0-9]+)-.+\.iso$/;
const FIREFOX_ADDRESS =
  /^https:\/\/(?:archive|ftp|releases|download-installer\.cdn)\.mozilla\.(?:org|net)\/pub\/firefox\/releases\/(?<version>[^/]+)\/(?<path>.+)$/;

function ubuntuFolders({ edition, version, update }) {
  const releases = [...new Set([version, version + update])];
  const imageRoot =
    edition === "ubuntu"
      ? "https://cdimage.ubuntu.com/releases"
      : `https://cdimage.ubuntu.com/${edition}/releases`;
  const imageFolders = releases.map(name => `${imageRoot}/${name}/release/`);
  if (edition !== "ubuntu") {
    return imageFolders;
  }
  return [
    ...releases.map(name => `https://releases.ubuntu.com/${name}/`),
    `https://old-releases.ubuntu.com/releases/${version + update}/`,
    ...imageFolders,
  ];
}

function debianFolders({ live, version, processor }) {
  const release = live ? `${version}-live` : version;
  const kinds = live ? ["iso-hybrid"] : ["iso-cd", "iso-dvd"];
  return [
    "https://cdimage.debian.org/debian-cd",
    "https://cdimage.debian.org/cdimage/archive",
  ].flatMap(root =>
    kinds.map(kind => `${root}/${release}/${processor}/${kind}/`)
  );
}

function listsNamedAfter(fileNames, pattern, foldersFor) {
  return fileNames.flatMap(name => {
    const parts = name.match(pattern)?.groups;
    return parts
      ? foldersFor(parts).map(folder => ({ folder, entryName: name }))
      : [];
  });
}

function firefoxLists(addresses) {
  return addresses.flatMap(address => {
    const parts = address.match(FIREFOX_ADDRESS)?.groups;
    return parts
      ? {
          folder: `https://archive.mozilla.org/pub/firefox/releases/${parts.version}/`,
          entryName: decodeURIComponent(parts.path.split(/[?#]/)[0]),
        }
      : [];
  });
}

const PUBLISHERS = [
  {
    keys: UBUNTU_KEYS,
    signatureEnding: ".gpg",
    lists: ({ fileNames }) =>
      listsNamedAfter(fileNames, UBUNTU_FILE, ubuntuFolders),
  },
  {
    keys: DEBIAN_KEYS,
    signatureEnding: ".sign",
    lists: ({ fileNames }) =>
      listsNamedAfter(fileNames, DEBIAN_FILE, debianFolders),
  },
  {
    keys: FIREFOX_KEYS,
    signatureEnding: ".asc",
    lists: ({ addresses }) => firefoxLists(addresses),
  },
];

async function checkList({ folder, entryName }, publisher, file) {
  const { sha256, isPrivate } = file;
  const listAddress = `${folder}SHA256SUMS`;
  const [list, signature] = await Promise.all([
    requestRecord(listAddress, { isPrivate }),
    requestRecord(listAddress + publisher.signatureEnding, { isPrivate }),
  ]);
  if (!list?.isFound) {
    return null;
  }
  const listed = fingerprintsFor(textOf(list), entryName);
  if (!listed.length) {
    return null;
  }
  if (!listed.includes(sha256)) {
    return "mismatch";
  }
  if (!signature) {
    return null;
  }
  const isSigned =
    signature.isFound &&
    (await isSignedByAny(publisher.keys, list.bytes, textOf(signature)));
  return isSigned ? "match" : "unsigned";
}

export async function checkOfficialLists(file) {
  const named = {
    ...file,
    fileNames: [...new Set(file.addresses.map(fileNameIn))],
  };
  const results = await Promise.all(
    PUBLISHERS.flatMap(publisher =>
      publisher.lists(named).map(list => checkList(list, publisher, file))
    )
  );
  return (
    ["match", "mismatch", "unsigned"].find(result =>
      results.includes(result)
    ) ?? null
  );
}
