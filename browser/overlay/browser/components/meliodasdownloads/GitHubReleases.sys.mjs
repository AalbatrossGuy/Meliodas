import { fileNameIn } from "moz-src:///browser/components/meliodasdownloads/ChecksumText.sys.mjs";
import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";

const RELEASE_FILE =
  /^https:\/\/github\.com\/(?<owner>[^/]+)\/(?<project>[^/]+)\/releases\/download\/(?<tag>.+)\/[^/]+$/;
const LATE_CHANGE_MS = 24 * 60 * 60 * 1000;

function releaseAddress({ owner, project, tag }) {
  const encodedTag = encodeURIComponent(decodeURIComponent(tag));
  return `https://api.github.com/repos/${owner}/${project}/releases/tags/${encodedTag}`;
}

function wasReplaced(asset, release) {
  const changedAfter =
    Date.parse(asset.updated_at) - Date.parse(release.published_at);
  return !release.immutable && changedAfter > LATE_CHANGE_MS;
}

export function isGitHubRelease(address) {
  return RELEASE_FILE.test(address);
}

function isStartedAtProject(link, { owner, project }) {
  const started = link.match(RELEASE_FILE)?.groups;
  return (
    started?.owner.toLowerCase() === owner.toLowerCase() &&
    started.project.toLowerCase() === project.toLowerCase()
  );
}

export async function checkGitHubRelease({
  sha256,
  addresses,
  link,
  isPrivate,
}) {
  const address = addresses.findLast(isGitHubRelease);
  if (!address) {
    return null;
  }
  const release = address.match(RELEASE_FILE).groups;
  const record = await requestRecord(releaseAddress(release), { isPrivate });
  if (!record?.isFound) {
    return null;
  }
  const published = JSON.parse(textOf(record));
  const asset = published.assets.find(
    ({ browser_download_url }) =>
      fileNameIn(browser_download_url) === fileNameIn(address)
  );
  if (!asset?.digest?.startsWith("sha256:")) {
    return null;
  }
  if (asset.digest !== `sha256:${sha256}`) {
    return "mismatch";
  }
  if (wasReplaced(asset, published)) {
    return "replaced";
  }
  if (!published.immutable || !isStartedAtProject(link, release)) {
    return null;
  }
  const name = `${release.owner}/${release.project}`;
  return { result: "match", source: { kind: "github", name } };
}
