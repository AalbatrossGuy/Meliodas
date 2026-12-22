import { FirefoxProtections } from "moz-src:///browser/components/meliodasfixer/FirefoxProtections.sys.mjs";
import { HawkControl } from "moz-src:///browser/components/meliodasfixer/HawkControl.sys.mjs";
import { isValidFix } from "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs";
import { StoppedLeaks } from "moz-src:///browser/components/meliodasleakguard/StoppedLeaks.sys.mjs";

const BLOCKED = 1;
const SCRIPT_FILTER = /#(?:@?)#\+js\((.*)\)$/;

function requestValue(url, site) {
  const { protocol, host, pathname } = url;
  const ownFile = Services.eTLD.getSchemelessSite(url.URI) === site;
  return `${protocol}//${host}${ownFile ? pathname : "/"}`;
}

export class ProtectionLog {
  constructor(tab, origin, usesHawk) {
    this.tab = tab;
    this.origin = origin;
    this.usesHawk = usesHawk;
    this.requests = new Map();
    this.scripts = new Map();
    this.leaks = new Map();
    this.pageScriptsReset = false;
  }

  add(found, fix) {
    if (!found.has(fix.value) && isValidFix(fix)) {
      found.set(fix.value, fix);
    }
  }

  addRequest(address, rawFilter) {
    const url = URL.parse(address);
    if (!url) {
      return;
    }
    const value = requestValue(url, new URL(this.origin).hostname);
    this.add(this.requests, {
      origin: this.origin,
      kind: "request",
      value,
      rawFilter,
    });
  }

  addEntry({ realm, type, url, filter }) {
    if (realm === "network" && filter.result === BLOCKED) {
      this.addRequest(url, filter.raw);
      return;
    }
    const script = type === "scriptlet" && SCRIPT_FILTER.exec(filter.raw);
    if (script?.[1]) {
      this.add(this.scripts, {
        origin: this.origin,
        kind: "script",
        value: script[1],
      });
    }
  }

  addLeaks() {
    for (const { company } of StoppedLeaks.list(this.tab.linkedBrowser)) {
      this.add(this.leaks, {
        origin: this.origin,
        kind: "leak",
        value: company,
      });
    }
  }

  async collect() {
    this.addLeaks();
    for (const origin of FirefoxProtections.blockedOrigins(
      this.tab.linkedBrowser
    )) {
      this.addRequest(origin);
    }
    if (!this.usesHawk) {
      return;
    }
    const { entries, pageScriptsReset } = await HawkControl.readLog(this.tab);
    entries.forEach(entry => this.addEntry(entry));
    this.pageScriptsReset ||= pageScriptsReset;
  }
}
