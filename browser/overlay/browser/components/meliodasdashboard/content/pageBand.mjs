import {
  HAWK,
  readSourcePage,
} from "chrome://browser/content/meliodasdashboard/sourcePage.mjs";

const { SyncScheduler } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs"
);

const STATUS_TOPIC = "meliodas-sync:status";
const byId = id => document.getElementById(id);

function showStatus(id, icon, title, detail, args) {
  const status = byId(id);
  status.hidden = false;
  status.querySelector(".status-icon").className = `status-icon icon-${icon}`;
  document.l10n.setAttributes(status.querySelector("strong"), title);
  document.l10n.setAttributes(status.querySelector(".muted"), detail, args);
}

function showConnection(connection) {
  showStatus(
    "connection-status",
    connection === "secure" ? "lock" : "warning",
    `dashboard-connection-${connection}`,
    `dashboard-connection-${connection}-detail`
  );
}

function showPageSite({ host, domains }) {
  document.l10n.setAttributes(
    byId("page-site"),
    domains.all ? "dashboard-site-domains" : "dashboard-site",
    { site: host, blocked: domains.blocked, all: domains.all }
  );
}

function countArgument(badgeText) {
  const count = Number(badgeText);
  return Number.isFinite(count) ? count : badgeText;
}

function showSourcePage() {
  const page = readSourcePage();
  byId("this-page").hidden = !page;
  byId("connection-status").hidden = !page;
  if (!page) {
    return;
  }
  byId("page-count").textContent = page.hawkCount;
  byId("page-count").hidden = !page.hawkCount;
  document.l10n.setAttributes(
    byId("page-summary"),
    page.hawkCount ? "dashboard-blocked-on-page" : "dashboard-the-page",
    { tool: HAWK.name, count: countArgument(page.hawkCount) }
  );
  showPageSite(page);
  showConnection(page.connection);
}

const DNS_PROVIDERS = {
  "cloudflare-dns.com": "Cloudflare",
  "quad9.net": "Quad9",
};

function providerName(address) {
  const host = URL.parse(address)?.hostname ?? address;
  const domain = Object.keys(DNS_PROVIDERS).find(name => host.endsWith(name));
  return DNS_PROVIDERS[domain] ?? host;
}

function showDns() {
  const { currentTrrMode, currentTrrURI } = Services.dns;
  const { MODE_TRRFIRST, MODE_TRRONLY } = Ci.nsIDNSService;
  const provider = providerName(currentTrrURI ?? "");
  if (currentTrrMode === MODE_TRRONLY) {
    showStatus("dns-status", "shield", "dashboard-dns-secure", "dashboard-dns-only", { provider });
  } else if (currentTrrMode === MODE_TRRFIRST) {
    showStatus("dns-status", "shield", "dashboard-dns-secure", "dashboard-dns-first", { provider });
  } else {
    showStatus("dns-status", "warning", "dashboard-dns-off", "dashboard-dns-off-detail");
  }
}

function minutesSince(time) {
  return Math.max(0, Math.round((Date.now() - time) / 60000));
}

function syncState() {
  const { state, lastSyncAt, errors } = SyncScheduler.status;
  if (state === "off") {
    return ["sync", "off"];
  }
  if (state === "syncing") {
    return ["sync", "syncing"];
  }
  if (state !== "idle") {
    return ["warning", state];
  }
  if (errors.length) {
    return ["warning", "problems"];
  }
  return lastSyncAt ? ["sync", "done"] : ["sync", "waiting"];
}

function showSync() {
  const [icon, state] = syncState();
  showStatus(
    "sync-status",
    icon,
    `dashboard-sync-${state}`,
    `dashboard-sync-${state}-detail`,
    { minutes: minutesSince(SyncScheduler.status.lastSyncAt) }
  );
}

export function showPageBand() {
  showSourcePage();
  showDns();
  showSync();
}

export function watchSync() {
  Services.obs.addObserver(showSync, STATUS_TOPIC);
  addEventListener(
    "unload",
    () => Services.obs.removeObserver(showSync, STATUS_TOPIC),
    { once: true }
  );
}
