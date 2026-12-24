import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PING_INTERVAL_SECONDS = 30;
const PING_TIMEOUT_SECONDS = 10;
const FIRST_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 5 * 60 * 1000;
const SETTLED_AFTER_MS = 30 * 1000;
const LONG_GAP_MS = 30 * 1000;

function pushUri() {
  const socketUrl = SyncSettings.serverUrl.replace(/^http/i, "ws");
  return Services.io.newURI(`${socketUrl}/v1/push`);
}

function newChannel(uri) {
  const scheme = uri.scheme === "wss" ? "wss" : "ws";
  const channel = Cc[`@mozilla.org/network/protocol;1?name=${scheme}`]
    .getService(Ci.nsIWebSocketProtocolHandler)
    .newWebSocketChannel();
  channel.initLoadInfo(
    null,
    Services.scriptSecurityManager.getSystemPrincipal(),
    null,
    Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
    Ci.nsIContentPolicy.TYPE_WEBSOCKET
  );
  channel.pingInterval = PING_INTERVAL_SECONDS;
  channel.pingTimeout = PING_TIMEOUT_SECONDS;
  return channel;
}

export class PushSocket {
  constructor({ onChange, onReconnect }) {
    this.onChange = onChange;
    this.onReconnect = onReconnect;
    this.channel = null;
    this.reconnectTimer = null;
    this.reconnectDelay = FIRST_RECONNECT_DELAY_MS;
    this.stopped = true;
    this.connectedAt = 0;
    this.droppedAt = 0;
  }

  get isHealthy() {
    return (
      this.connectedAt > 0 && Date.now() - this.connectedAt >= SETTLED_AFTER_MS
    );
  }

  async start() {
    this.stopped = false;
    let token;
    try {
      token = await SyncAuth.validAccessToken();
    } catch {
      this.scheduleReconnect();
      return;
    }
    if (this.stopped || this.channel) {
      return;
    }
    const uri = pushUri();
    const channel = newChannel(uri);
    this.channel = channel;
    channel.asyncOpen(uri, uri.spec, {}, 0, this.listener(token, channel), null);
  }

  listener(token, channel) {
    const whenCurrent = action => () => {
      if (this.channel === channel) {
        action();
      }
    };
    return {
      onStart: whenCurrent(() => this.opened(token)),
      onMessageAvailable: (context, text) => this.received(text),
      onBinaryMessageAvailable() {},
      onAcknowledge() {},
      onServerClose() {},
      onError() {},
      onStop: whenCurrent(() => this.scheduleReconnect()),
    };
  }

  opened(token) {
    const minutes = SyncSettings.connectionMinutes;
    this.channel.sendMsg(JSON.stringify({ token, minutes }));
    this.connectedAt = Date.now();
    const wasGoneLong =
      this.droppedAt > 0 && this.connectedAt - this.droppedAt >= LONG_GAP_MS;
    this.droppedAt = 0;
    if (wasGoneLong) {
      this.onReconnect();
    }
  }

  received(text) {
    this.reconnectDelay = FIRST_RECONNECT_DELAY_MS;
    const change = JSON.parse(text);
    if (change.device !== SyncSettings.deviceId) {
      this.onChange(change.collection);
    }
  }

  scheduleReconnect() {
    if (this.isHealthy) {
      this.reconnectDelay = FIRST_RECONNECT_DELAY_MS;
    }
    if (this.connectedAt) {
      this.droppedAt = Date.now();
    }
    this.connectedAt = 0;
    this.channel = null;
    lazy.clearTimeout(this.reconnectTimer);
    if (this.stopped) {
      return;
    }
    this.reconnectTimer = lazy.setTimeout(
      () => this.start(),
      this.reconnectDelay
    );
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
  }

  renew() {
    this.channel?.close(Ci.nsIWebSocketChannel.CLOSE_NORMAL, "");
  }

  stop() {
    this.stopped = true;
    this.connectedAt = 0;
    this.droppedAt = 0;
    lazy.clearTimeout(this.reconnectTimer);
    this.channel?.close(Ci.nsIWebSocketChannel.CLOSE_NORMAL, "");
    this.channel = null;
  }
}
