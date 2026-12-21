import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PING_INTERVAL_SECONDS = 30;
const PING_TIMEOUT_SECONDS = 10;
const MAX_RECONNECT_DELAY_MS = 5 * 60 * 1000;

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
  constructor(onChange) {
    this.onChange = onChange;
    this.channel = null;
    this.reconnectTimer = null;
    this.reconnectDelay = 1000;
    this.stopped = true;
  }

  async start() {
    this.stopped = false;
    const token = await SyncAuth.validAccessToken();
    const uri = pushUri();
    this.channel = newChannel(uri);
    this.channel.asyncOpen(uri, uri.spec, {}, 0, this.listener(token), null);
  }

  listener(token) {
    return {
      onStart: () => {
        this.channel.sendMsg(JSON.stringify({ token }));
      },
      onMessageAvailable: (context, text) => {
        this.reconnectDelay = 1000;
        const change = JSON.parse(text);
        if (change.device !== SyncSettings.deviceId) {
          this.onChange(change.collection);
        }
      },
      onBinaryMessageAvailable() {},
      onAcknowledge() {},
      onServerClose() {},
      onError() {},
      onStop: () => this.scheduleReconnect(),
    };
  }

  scheduleReconnect() {
    this.channel = null;
    if (this.stopped) {
      return;
    }
    this.reconnectTimer = lazy.setTimeout(() => {
      this.start().catch(() => this.scheduleReconnect());
    }, this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
  }

  stop() {
    this.stopped = true;
    lazy.clearTimeout(this.reconnectTimer);
    this.channel?.close(Ci.nsIWebSocketChannel.CLOSE_NORMAL, "");
    this.channel = null;
  }
}
