import { GiteaClient } from "moz-src:///browser/components/meliodaseditor/GiteaClient.sys.mjs";
import { RegistryLookup } from "moz-src:///browser/components/meliodashandover/RegistryLookup.sys.mjs";
import { PaperworkStore } from "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
});

const HAWK_ID = "uBlock0@raymondhill.net";
const BOAR_ID = "{446900e4-71c2-419f-a6a7-df9c091e268b}";
const UPDATE_FEED_PREF = "meliodas.update.manifestURL";
export const UNWANTED = "unwanted";

const BROWSER_HOSTS = [
  [/^(webextensions|firefox)\.settings\.services\.mozilla\.com$/, "settings"],
  [/^firefox-settings-attachments\.cdn\.mozilla\.net$/, "settings"],
  [/^content-signature(-\d+)?\.cdn\.mozilla\.net$/, "settings"],
  [/^([\w-]+\.)*addons\.mozilla\.org$/, "addons"],
  [/^addons\.cdn\.mozilla\.net$/, "addons"],
  [/^safebrowsing\.google(apis)?\.com$/, "safe-browsing"],
  [/^sb-ssl\.google\.com$/, "safe-browsing"],
  [/^shavar\.services\.mozilla\.com$/, "tracker-lists"],
  [/^(blocked|tracking-protection)\.cdn\.mozilla\.net$/, "tracker-lists"],
  [/^aus5\.mozilla\.org$/, "video-codecs"],
  [/^ciscobinary\.openh264\.org$/, "video-codecs"],
  [/^([\w-]+\.)*gvt1\.com$/, "video-codecs"],
  [/^(update\.googleapis|www\.google)\.com$/, "video-codecs"],
  [/^push\.services\.mozilla\.com$/, "push"],
  [/^detectportal\.firefox\.com$/, "network-check"],
  [/^location\.services\.mozilla\.com$/, "region"],
  [/^formulae\.brew\.sh$/, "download-checks"],
  [/^api\.github\.com$/, "download-checks"],
  [/^(old-)?releases\.ubuntu\.com$/, "download-checks"],
  [/^cdimage\.(ubuntu\.com|debian\.org)$/, "download-checks"],
  [/^archive\.mozilla\.org$/, "download-checks"],
  [/^(product-details|www)\.mozilla\.org$/, "firefox-releases"],
  [/^incoming\.telemetry\.mozilla\.org$/, UNWANTED],
  [/^(normandy|contile|merino|ads|dap)\.([\w-]+\.)*mozilla\.(org|net|com)$/, UNWANTED],
  [/^([\w-]+\.)*mozilla\.fastly-edge\.com$/, UNWANTED],
  [/^mozilla-ohttp\.fastly-edge\.com$/, UNWANTED],
];

const HAWK_HOSTS = [
  /^ublockorigin\.(github\.io|pages\.dev)$/,
  /^cdn\.(jsdelivr\.net|statically\.io)$/,
  /^raw\.githubusercontent\.com$/,
  /^curbengh\.github\.io$/,
  /^(malware|phishing)-filter\.(gitlab\.io|pages\.dev)$/,
  /^pgl\.yoyo\.org$/,
  /^publicsuffix\.org$/,
  /^secure\.fanboy\.co\.nz$/,
  /^(www\.)?easylist\.to$/,
  /^easylist-downloads\.adblockplus\.org$/,
  /^filters\.adtidy\.org$/,
];

const BOAR_HOSTS = [/^([\w-]+\.)*bitwarden\.(com|net|eu)$/];

function hostOf(address) {
  return URL.parse(address)?.hostname ?? "";
}

function searchHost() {
  return lazy.SearchService.hasSuccessfullyInitialized
    ? hostOf(lazy.SearchService.defaultEngine?.searchForm)
    : "";
}

function ownServices() {
  return new Map(
    [
      [hostOf(SyncSettings.serverUrl), "sync"],
      ...SyncSettings.placeAddresses.map(address => [
        hostOf(address),
        "sync-storage",
      ]),
      [hostOf(SyncSettings.issuerUrl), "sync-sign-in"],
      [hostOf(Services.prefs.getStringPref(UPDATE_FEED_PREF, "")), "sync"],
      [hostOf(Services.dns.currentTrrURI), "secure-dns"],
      [searchHost(), "search"],
      [hostOf(PaperworkStore.connection?.address), "paperless"],
      [hostOf(GiteaClient.connection?.address), "gitea"],
      ...ShelfStore.addresses().map(address => [hostOf(address), "home-shelf"]),
    ].filter(([host]) => host)
  );
}

function browserPurpose(host) {
  return (
    ownServices().get(host) ??
    BROWSER_HOSTS.find(([pattern]) => pattern.test(host))?.[1] ??
    (RegistryLookup.hosts.has(host) ? "registration-dates" : null)
  );
}

export function purposeOf(host, owner) {
  const matches = pattern => pattern.test(host);
  if (owner === HAWK_ID) {
    return HAWK_HOSTS.some(matches) ? "filter-lists" : null;
  }
  if (owner === BOAR_ID) {
    return BOAR_HOSTS.some(matches) ? "vault" : null;
  }
  return browserPurpose(host);
}

export function isExplained(purpose) {
  return purpose !== null && purpose !== UNWANTED;
}
