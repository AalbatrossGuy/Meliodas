import {
  checkGitHubRelease,
  isGitHubRelease,
} from "moz-src:///browser/components/meliodasdownloads/GitHubReleases.sys.mjs";
import { checkHomebrew } from "moz-src:///browser/components/meliodasdownloads/HomebrewList.sys.mjs";
import { checkOfficialLists } from "moz-src:///browser/components/meliodasdownloads/OfficialLists.sys.mjs";
import { RememberedFiles } from "moz-src:///browser/components/meliodasdownloads/RememberedFiles.sys.mjs";
import { checkSiteChecksums } from "moz-src:///browser/components/meliodasdownloads/SiteChecksums.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

ChromeUtils.defineLazyGetter(
  lazy,
  "texts",
  () => new Localization(["browser/meliodasDownloads.ftl"], true)
);

const CHECK_PREF = "meliodas.downloads.verify";
const TIME_LIMIT_MS = 8000;
const CHECKED_KINDS =
  /\.(?:dmg|m?pkg|xip|iso|img|exe|msi[xp]?|msixbundle|appx|appimage|deb|rpm|flatpak|flatpakref|snap|apk|jar|run|zip|7z|rar|tar|tgz|tbz2?|txz|tzst|gz|bz2|xz|zst)$/i;
const VERIFIED = "verified";
const NOT_VERIFIED = "not-verified";
const OFFICIAL_SOURCE = { kind: "official", name: "" };

function originOf({ saver: { request } }) {
  return request instanceof Ci.nsIHttpChannel
    ? {
        redirects: request.loadInfo.redirectChain.map(
          ({ principal }) => principal.asciiSpec
        ),
        isSubmitted: request.requestMethod !== "GET",
      }
    : null;
}

function addressesOf(redirects, { source }) {
  return [...new Set([...redirects, source.url])]
    .filter(address => /^https?:/.test(address))
    .map(address => address.split("#")[0]);
}

function isCheckable({ source, target }) {
  return (
    Services.prefs.getBoolPref(CHECK_PREF, false) &&
    /^https?:/.test(source.url) &&
    CHECKED_KINDS.test(target.path)
  );
}

function hexOf(binaryText) {
  return Array.from(binaryText, letter =>
    letter.charCodeAt(0).toString(16).padStart(2, "0")
  ).join("");
}

async function fingerprintOf({ saver, target }) {
  const known = saver.getSha256Hash();
  return known
    ? hexOf(known)
    : IOUtils.computeHexDigest(target.partFilePath || target.path, "sha256");
}

async function describe(download, { redirects = [], isSubmitted = false }) {
  const { source, target } = download;
  const addresses = addressesOf(redirects, download);
  return {
    sha256: await fingerprintOf(download),
    fileName: PathUtils.filename(target.path),
    path: target.path,
    address: source.url,
    addresses,
    link: addresses[0],
    isSubmitted,
    isPrivate: source.isPrivate,
  };
}

async function resultOf(check, file) {
  try {
    const found = await check(file);
    return typeof found === "string" ? { result: found } : found;
  } catch (error) {
    console.error("Download check failed", error);
    return null;
  }
}

function withinTimeLimit(result) {
  const { promise, resolve } = Promise.withResolvers();
  lazy.setTimeout(resolve, TIME_LIMIT_MS, null);
  return Promise.race([result, promise]);
}

function verified({ source = OFFICIAL_SOURCE }) {
  return { label: VERIFIED, isWrong: false, source };
}

function decide({ homebrew, official, github, site, remembered }) {
  const isMatch = found => found?.result === "match";
  const listed = [homebrew, official].find(isMatch);
  if (listed) {
    return verified(listed);
  }
  const differs = [homebrew, official, github, site].some(
    found => found?.result === "mismatch"
  );
  if (differs) {
    return { label: NOT_VERIFIED, isWrong: true };
  }
  if (isMatch(github)) {
    return verified(github);
  }
  if (remembered === "mismatch") {
    return { label: NOT_VERIFIED, isWrong: true };
  }
  const isDoubtful =
    official?.result === "unsigned" || github?.result === "replaced";
  return { label: isDoubtful ? NOT_VERIFIED : "", isWrong: false };
}

async function inspect(file) {
  const checks = [checkHomebrew, checkOfficialLists, checkGitHubRelease];
  if (!file.addresses.some(isGitHubRelease)) {
    checks.push(checkSiteChecksums);
  }
  const [homebrew, official, github, site] = await Promise.all(
    checks.map(check => withinTimeLimit(resultOf(check, file)))
  );
  const remembered = RememberedFiles.check(file);
  return decide({ homebrew, official, github, site, remembered });
}

export const DownloadVerifier = {
  heldFiles: new WeakMap(),
  origins: new WeakMap(),

  init() {
    Services.prefs.getDefaultBranch("").setBoolPref(CHECK_PREF, true);
    RememberedFiles.init().catch(console.error);
    lazy.Downloads.getList(lazy.Downloads.ALL)
      .then(list => list.addView(this))
      .catch(console.error);
  },

  onDownloadAdded(download) {
    this.noteOrigin(download);
  },

  noteOrigin(download) {
    const origin = this.origins.has(download) ? null : originOf(download);
    if (origin) {
      this.origins.set(download, origin);
    }
  },

  onDownloadChanged(download) {
    this.noteOrigin(download);
    const file = this.heldFiles.get(download);
    if (file && download.succeeded) {
      this.heldFiles.delete(download);
      RememberedFiles.accept(file);
    }
  },

  async shouldHold(download) {
    if (!isCheckable(download)) {
      return false;
    }
    try {
      await RememberedFiles.init();
      this.noteOrigin(download);
      const file = await describe(download, this.origins.get(download) ?? {});
      const { label, isWrong, source = null } = await inspect(file);
      RememberedFiles.setLabel(file, label, source);
      const isHeld = isWrong && Boolean(download.target.partFilePath);
      if (isHeld) {
        this.heldFiles.set(download, file);
        download.launchWhenSucceeded = false;
      } else if (!isWrong) {
        RememberedFiles.accept(file);
      }
      return isHeld;
    } catch (error) {
      console.error("Download check failed", error);
      return false;
    }
  },

  labelId({ source, target }) {
    const label = RememberedFiles.labelFor(
      source.url,
      target.path,
      source.isPrivate
    );
    return label ? `downloads-${label}` : "";
  },

  sourceText({ source, target }) {
    const found = RememberedFiles.sourceFor(
      source.url,
      target.path,
      source.isPrivate
    );
    return found
      ? lazy.texts.formatValueSync(`downloads-source-${found.kind}`, {
          name: found.name,
        })
      : "";
  },
};
