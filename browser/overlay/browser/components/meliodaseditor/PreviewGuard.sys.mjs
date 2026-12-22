import { PreviewContainers } from "moz-src:///browser/components/meliodaseditor/PreviewContainers.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  webrtcUI: "resource:///modules/webrtcUI.sys.mjs",
});

const PUBLIC_ADDRESSES_PREF = "network.lna.address_space.public.override";
const SERVER_ADDRESS = "127.0.0.1";
const REQUEST_TOPICS = ["http-on-opening-request", "http-on-modify-request"];
const REFUSED_PERMISSIONS = [
  "camera",
  "desktop-notification",
  "geo",
  "local-network",
  "loopback-network",
  "microphone",
  "midi",
  "screen",
];
const { HTTPS_ONLY_EXEMPT } = Ci.nsILoadInfo;
const { TYPE_DOCUMENT } = Ci.nsIContentPolicy;

function block(channel) {
  channel.loadInfo.httpsOnlyStatus |= HTTPS_ONLY_EXEMPT;
  channel.cancel(Cr.NS_ERROR_BLOCKED_BY_POLICY);
}

function refusePermissions(origin, userContextId) {
  const principal = Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI(origin),
    { userContextId }
  );
  for (const permission of REFUSED_PERMISSIONS) {
    Services.perms.addFromPrincipal(
      principal,
      permission,
      Services.perms.DENY_ACTION,
      Services.perms.EXPIRE_SESSION
    );
  }
}

export const PreviewGuard = {
  previews: new Map(),
  refuseCall: null,

  add(userContextId, preview) {
    if (!this.previews.size) {
      this.start();
    }
    this.previews.set(userContextId, preview);
    refusePermissions(preview.origin, userContextId);
    this.treatAsPublic();
  },

  remove(userContextId) {
    if (!this.previews.delete(userContextId)) {
      return;
    }
    this.treatAsPublic();
    if (!this.previews.size) {
      this.stop();
    }
  },

  treatAsPublic() {
    const servers = [...this.previews.values()].map(
      ({ origin }) => `${SERVER_ADDRESS}:${URL.parse(origin).port}`
    );
    Services.prefs
      .getDefaultBranch("")
      .setStringPref(PUBLIC_ADDRESSES_PREF, servers.join(","));
  },

  start() {
    this.refuseCall = request => this.answerCall(request);
    lazy.webrtcUI.addPeerConnectionBlocker(this.refuseCall);
    for (const topic of REQUEST_TOPICS) {
      Services.obs.addObserver(this, topic);
    }
  },

  stop() {
    lazy.webrtcUI.removePeerConnectionBlocker(this.refuseCall);
    for (const topic of REQUEST_TOPICS) {
      Services.obs.removeObserver(this, topic);
    }
  },

  observe(subject) {
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const { userContextId } = channel.loadInfo.originAttributes;
    if (!PreviewContainers.owns(userContextId)) {
      return;
    }
    const preview = this.previews.get(userContextId);
    if (channel.URI.prePath === preview?.origin) {
      return;
    }
    const isLeaving =
      channel.loadInfo.externalContentPolicyType === TYPE_DOCUMENT;
    if (isLeaving || !preview?.isOnline) {
      block(channel);
      preview?.onBlocked(channel.URI.spec, isLeaving);
    }
  },

  blocksOtherApp(browsingContext, uri) {
    const userContextId = browsingContext?.originAttributes.userContextId;
    if (!PreviewContainers.owns(userContextId)) {
      return false;
    }
    this.previews.get(userContextId)?.onBlocked(uri.spec, true);
    return true;
  },

  answerCall({ innerWindowID }) {
    const page = WindowGlobalParent.getByInnerWindowId(innerWindowID);
    const { userContextId } = page.documentPrincipal.originAttributes;
    if (!PreviewContainers.owns(userContextId)) {
      return "allow";
    }
    return this.previews.get(userContextId)?.isOnline ? "allow" : "deny";
  },
};
