import {
  BROWSER_OWNER,
  CERTIFICATE_CHECK,
  ConnectionLog,
  OPEN_SITE,
  SAVED_FILE,
  SITE_ICON,
  SITE_ICON_CONTAINER,
} from "moz-src:///browser/components/meliodasaudit/ConnectionLog.sys.mjs";
import {
  isExplained,
  purposeOf,
} from "moz-src:///browser/components/meliodasaudit/KnownHosts.sys.mjs";
import { RegistryLookup } from "moz-src:///browser/components/meliodashandover/RegistryLookup.sys.mjs";
import { GiteaClient } from "moz-src:///browser/components/meliodaseditor/GiteaClient.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  EarlyRequests:
    "moz-src:///browser/components/meliodasstart/EarlyRequests.sys.mjs",
  PanelMultiView:
    "moz-src:///browser/components/customizableui/PanelMultiView.sys.mjs",
});

const REQUEST_TOPIC = "http-on-modify-request";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const PRIVATE_ENDED_TOPIC = "last-pb-context-exited";
const MENU_ITEM_ID = "appMenu-meliodas-audit-button";
const ATTENTION_MARK = "●";
const {
  TYPE_DOCUMENT,
  TYPE_SUBDOCUMENT,
  TYPE_SAVEAS_DOWNLOAD,
} = Ci.nsIContentPolicy;
const PAGE_TYPES = [TYPE_DOCUMENT, TYPE_SUBDOCUMENT];
const UNNAMED_HOSTS = [CERTIFICATE_CHECK, OPEN_SITE, SAVED_FILE, SITE_ICON];
const MAX_REMEMBERED_HOSTS = 5000;

export const AUDIT_CHANGED = "meliodas-audit:changed";

function ownerOf({ triggeringPrincipal, loadingPrincipal, browsingContext }) {
  const addonId = triggeringPrincipal?.addonId || loadingPrincipal?.addonId;
  if (addonId) {
    const page = browsingContext?.top.currentWindowGlobal?.documentPrincipal;
    return page?.isContentPrincipal && !page.addonId ? null : addonId;
  }
  const isOwnLoad =
    triggeringPrincipal?.isSystemPrincipal &&
    (!loadingPrincipal || loadingPrincipal.isSystemPrincipal);
  return isOwnLoad ? BROWSER_OWNER : null;
}

function bytesIn(channel) {
  if (!(channel instanceof Ci.nsIUploadChannel) || !channel.uploadStream) {
    return 0;
  }
  try {
    return channel.uploadStream.available();
  } catch {
    return 0;
  }
}

function openSites() {
  return new Set(
    lazy.BrowserWindowTracker.orderedWindows
      .flatMap(win => win.gBrowser?.browsers ?? [])
      .map(({ currentURI }) => currentURI)
      .filter(uri => uri.schemeIs("https") || uri.schemeIs("http"))
      .map(uri => Services.eTLD.getSchemelessSite(uri))
  );
}

function rememberHost(hosts, host) {
  if (hosts.size >= MAX_REMEMBERED_HOSTS) {
    hosts.delete(hosts.values().next().value);
  }
  hosts.add(host);
}

export const SelfAudit = {
  seenHosts: new Set(),
  privateHosts: new Set(),
  needsAttention: false,
  hasFailed: false,

  init() {
    Services.obs.addObserver(this, REQUEST_TOPIC);
    lazy.EarlyRequests.handOver().forEach(channel =>
      this.observe(channel, REQUEST_TOPIC)
    );
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    Services.obs.addObserver(this, PRIVATE_ENDED_TOPIC);
    Promise.all([
      ConnectionLog.init(),
      RegistryLookup.init(),
      ShelfStore.init(),
      GiteaClient.init(),
    ])
      .then(() => this.updateAttention())
      .catch(error => this.fail(error));
  },

  fail(error) {
    console.error("Connection log failed", error);
    this.hasFailed = true;
    this.updateAttention();
  },

  observe(subject, topic) {
    if (topic === WINDOW_READY_TOPIC) {
      this.markMenu(subject);
      return;
    }
    if (topic === PRIVATE_ENDED_TOPIC) {
      this.privateHosts.clear();
      return;
    }
    if (subject instanceof Ci.nsIHttpChannel) {
      this.requestSent(subject);
    }
  },

  requestSent(channel) {
    const { loadInfo, URI } = channel;
    if (loadInfo.originAttributes.privateBrowsingId) {
      rememberHost(this.privateHosts, URI.asciiHost);
      return;
    }
    rememberHost(this.seenHosts, URI.asciiHost);
    if (PAGE_TYPES.includes(loadInfo.externalContentPolicyType)) {
      return;
    }
    const owner = ownerOf(loadInfo);
    if (owner) {
      const request = {
        uri: URI,
        owner,
        bytesSent: bytesIn(channel),
        isDownload:
          loadInfo.externalContentPolicyType === TYPE_SAVEAS_DOWNLOAD,
        isSiteIcon:
          loadInfo.originAttributes.userContextId === SITE_ICON_CONTAINER,
        isCertificateCheck: channel.QueryInterface(Ci.nsIHttpChannelInternal)
          .isOCSP,
      };
      ConnectionLog.init()
        .then(() => this.record(request))
        .catch(error => this.fail(error));
    }
  },

  nameFor({ uri, owner, isDownload, isCertificateCheck, isSiteIcon }) {
    if (isCertificateCheck) {
      return CERTIFICATE_CHECK;
    }
    if (isSiteIcon) {
      return SITE_ICON;
    }
    const host = uri.asciiHost;
    if (purposeOf(host, owner) !== null || ConnectionLog.isExpected(host)) {
      return host;
    }
    if (isDownload) {
      return SAVED_FILE;
    }
    return openSites().has(Services.eTLD.getSchemelessSite(uri))
      ? OPEN_SITE
      : host;
  },

  record(request) {
    const { owner, bytesSent } = request;
    const host = this.nameFor(request);
    ConnectionLog.add(host, owner, bytesSent);
    if (!this.needsAttention && !this.isFine({ host, owner })) {
      this.updateAttention();
    }
  },

  isFine({ host, owner }) {
    return (
      UNNAMED_HOSTS.includes(host) ||
      isExplained(purposeOf(host, owner)) ||
      ConnectionLog.isExpected(host)
    );
  },

  hosts() {
    return ConnectionLog.hosts().map(entry => ({
      ...entry,
      purpose: purposeOf(entry.host, entry.owner),
      isFine: this.isFine(entry),
    }));
  },

  setExpected(host) {
    ConnectionLog.setExpected(host);
    this.updateAttention();
  },

  clear() {
    ConnectionLog.clear();
    this.updateAttention();
  },

  updateAttention() {
    this.needsAttention =
      this.hasFailed || this.hosts().some(({ isFine }) => !isFine);
    lazy.BrowserWindowTracker.orderedWindows.forEach(win => this.markMenu(win));
    Services.obs.notifyObservers(null, AUDIT_CHANGED);
  },

  markMenu({ document }) {
    const item = lazy.PanelMultiView.getViewNode(document, MENU_ITEM_ID);
    if (!item) {
      return;
    }
    document.l10n.setAttributes(
      item,
      this.needsAttention ? "audit-menu-item-attention" : "audit-menu-item"
    );
    if (this.needsAttention) {
      item.setAttribute("shortcut", ATTENTION_MARK);
    } else {
      item.removeAttribute("shortcut");
    }
  },
};
