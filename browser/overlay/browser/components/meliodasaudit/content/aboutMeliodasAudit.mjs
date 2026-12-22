import {
  collectionRow,
  connectionRow,
  deviceRow,
  ownerSections,
} from "chrome://browser/content/meliodasaudit/auditViews.mjs";

const MODULE_ROOT = "moz-src:///browser/components/meliodasaudit/";
const { AUDIT_CHANGED, SelfAudit } = ChromeUtils.importESModule(
  `${MODULE_ROOT}SelfAudit.sys.mjs`
);
const { BROWSER_OWNER, ConnectionLog } = ChromeUtils.importESModule(
  `${MODULE_ROOT}ConnectionLog.sys.mjs`
);
const { purposeOf } = ChromeUtils.importESModule(
  `${MODULE_ROOT}KnownHosts.sys.mjs`
);
const { openConnections } = ChromeUtils.importESModule(
  `${MODULE_ROOT}OpenConnections.sys.mjs`
);
const { checkApp, outsideCommand } = ChromeUtils.importESModule(
  `${MODULE_ROOT}AppCheck.sys.mjs`
);
const { serverContents } = ChromeUtils.importESModule(
  `${MODULE_ROOT}ServerContents.sys.mjs`
);

const element = id => document.getElementById(id);

function localize(id, messageId, details) {
  document.l10n.setAttributes(element(id), messageId, details);
}

function renderHosts() {
  const hosts = SelfAudit.hosts();
  const attentionCount = hosts.filter(({ isFine }) => !isFine).length;
  const hostCount = new Set(hosts.map(({ host }) => host)).size;
  localize("host-summary", "audit-summary", { count: hostCount });
  localize(
    "attention-summary",
    SelfAudit.hasFailed ? "audit-log-failed" : "audit-attention",
    { count: attentionCount }
  );
  element("empty").hidden = Boolean(hosts.length);
  element("owners").replaceChildren(
    ...ownerSections(hosts, host => SelfAudit.setExpected(host))
  );
}

function renderSecureDns() {
  const host = URL.parse(Services.dns.currentTrrURI)?.hostname;
  element("secure-dns").hidden = !host;
  if (host) {
    localize("secure-dns", "audit-secure-dns", { host });
  }
}

function isAccountedFor({ hosts }) {
  return hosts.some(
    host =>
      SelfAudit.seenHosts.has(host) || purposeOf(host, BROWSER_OWNER) !== null
  );
}

function isPrivate({ hosts }) {
  return hosts.some(
    host =>
      SelfAudit.privateHosts.has(host) && !SelfAudit.seenHosts.has(host)
  );
}

async function renderOpenConnections() {
  const connections = (await openConnections()).filter(
    connection => !isPrivate(connection)
  );
  const unexplained = connections.filter(
    connection => !isAccountedFor(connection)
  );
  localize("open-summary", "audit-open-summary", {
    total: connections.length,
    unexplained: unexplained.length,
  });
  element("open-list").replaceChildren(...unexplained.map(connectionRow));
  element("open-list").hidden = !unexplained.length;
}

async function renderAppCheck() {
  element("outside-command").textContent = outsideCommand();
  const { result } = await checkApp().catch(error => {
    console.error("App check failed", error);
    return { result: "failed" };
  });
  localize("app-result", "audit-app-result", { result });
  localize("app-details", "audit-app-details", { result });
}

async function renderServerContents() {
  element("server-contents").hidden = true;
  element("server-message").hidden = false;
  localize("server-message", "audit-server-loading");
  try {
    const contents = await serverContents();
    if (!contents) {
      localize("server-message", "audit-server-signed-out");
      return;
    }
    element("server-devices").replaceChildren(
      ...contents.devices.map(deviceRow)
    );
    element("server-collections").replaceChildren(
      ...contents.collections.map(collectionRow)
    );
    element("server-message").hidden = true;
    element("server-contents").hidden = false;
  } catch (error) {
    console.error("Could not read the sync server", error);
    localize("server-message", "audit-server-failed");
  }
}

element("clear").addEventListener("click", () => SelfAudit.clear());
element("check-server").addEventListener("click", renderServerContents);
element("copy-command").addEventListener("click", () =>
  navigator.clipboard.writeText(outsideCommand())
);
Services.obs.addObserver(renderHosts, AUDIT_CHANGED);
window.addEventListener("unload", () =>
  Services.obs.removeObserver(renderHosts, AUDIT_CHANGED)
);

await ConnectionLog.init();
renderHosts();
renderSecureDns();
await Promise.all([renderOpenConnections(), renderAppCheck()]);
