const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const MANIFEST_PREF = "meliodas.update.manifestURL";
const DISMISSED_PREF = "meliodas.update.dismissedBuildID";
const NOTIFICATION_ID = "meliodas-update-available";
const SIGNING_PUBLIC_KEY = "qTYzvA6mii7Q+6DCp8y1Q2AvgHC+uYXdlNz0Qo/0uG0=";
const FIRST_CHECK_DELAY_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BUILD_ID_PATTERN = /^\d{14}$/;
const VERSION_PATTERN = /^\d+(\.\d+){1,3}$/;

function platformName() {
  const platforms = { Darwin: "macos", Linux: "linux", WINNT: "windows" };
  return platforms[Services.appinfo.OS] ?? "";
}

function manifestUrl() {
  const base = Services.prefs.getStringPref(MANIFEST_PREF, "");
  if (!base.startsWith("https://")) {
    return "";
  }
  return platformName() ? `${base.replace(/\/+$/, "")}/${platformName()}.json` : "";
}

function isNewer(manifest) {
  const dismissed = Services.prefs.getStringPref(DISMISSED_PREF, "");
  return (
    typeof manifest.buildId === "string" &&
    typeof manifest.version === "string" &&
    BUILD_ID_PATTERN.test(manifest.buildId) &&
    VERSION_PATTERN.test(manifest.version) &&
    manifest.buildId > Services.appinfo.appBuildID &&
    manifest.buildId !== dismissed
  );
}

function trustedDownloadUrl(manifest) {
  const download = new URL(manifest.url, manifestUrl());
  return download.origin === new URL(manifestUrl()).origin ? download.href : "";
}

async function fetchFeedFile(url) {
  const response = await fetch(url, { cache: "no-store", credentials: "omit" });
  return response.ok ? response : null;
}

async function isSignedByMeliodas(manifestBytes, signatureText) {
  const publicKey = await crypto.subtle.importKey(
    "raw",
    Uint8Array.fromBase64(SIGNING_PUBLIC_KEY),
    "Ed25519",
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "Ed25519",
    publicKey,
    Uint8Array.fromBase64(signatureText),
    manifestBytes
  );
}

async function fetchSignedManifest() {
  const manifestResponse = await fetchFeedFile(manifestUrl());
  if (!manifestResponse) {
    return null;
  }
  const manifestBytes = await manifestResponse.arrayBuffer();
  const signatureResponse = await fetchFeedFile(`${manifestUrl()}.sig`);
  const trusted =
    signatureResponse &&
    (await isSignedByMeliodas(manifestBytes, await signatureResponse.text()));
  if (!trusted) {
    throw new Error("update manifest signature is missing or wrong");
  }
  return JSON.parse(new TextDecoder().decode(manifestBytes));
}

async function showNotification(manifest, downloadUrl) {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  if (!win || win.gNotificationBox.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  await win.gNotificationBox.appendNotification(
    NOTIFICATION_ID,
    {
      label: `Meliodas ${manifest.version} is available.`,
      priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
      eventCallback: event => {
        if (event === "dismissed") {
          Services.prefs.setStringPref(DISMISSED_PREF, manifest.buildId);
        }
      },
    },
    [
      {
        label: "Download",
        callback: () => win.openTrustedLinkIn(downloadUrl, "tab"),
      },
    ]
  );
}

export const UpdateChecker = {
  intervalTimer: null,
  firstTimer: null,

  init() {
    if (!manifestUrl()) {
      return;
    }
    this.firstTimer = lazy.setTimeout(() => this.check(), FIRST_CHECK_DELAY_MS);
    this.intervalTimer = lazy.setInterval(() => this.check(), CHECK_INTERVAL_MS);
  },

  uninit() {
    lazy.clearTimeout(this.firstTimer);
    lazy.clearInterval(this.intervalTimer);
  },

  async check() {
    try {
      const manifest = await fetchSignedManifest();
      if (!manifest) {
        return;
      }
      const downloadUrl = trustedDownloadUrl(manifest);
      if (downloadUrl && isNewer(manifest)) {
        await showNotification(manifest, downloadUrl);
      }
    } catch (error) {
      console.warn("Meliodas update check failed", error);
    }
  },
};
