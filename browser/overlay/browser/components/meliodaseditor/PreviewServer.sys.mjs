const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const LOCAL_ONLY = true;
const ANY_PORT = -1;
const DEFAULT_BACKLOG = -1;
const MAX_REQUEST_LENGTH = 65536;
const REQUEST_END = "\r\n\r\n";
const REQUEST_TIME_LIMIT_MS = 5000;
const HOST_LINE = /^host:[ \t]*([^\r\n]*)/im;
const OFFLINE_RULES = [
  "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:",
  "webrtc 'block'",
  "form-action 'self'",
].join("; ");

function streamOf(bytes) {
  const stream = Cc[
    "@mozilla.org/io/arraybuffer-input-stream;1"
  ].createInstance(Ci.nsIArrayBufferInputStream);
  stream.setData(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return stream;
}

function readRequest(input) {
  const { promise, resolve, reject } = Promise.withResolvers();
  let text = "";
  const waitForMore = () =>
    input.asyncWait({ onInputStreamReady }, 0, 0, Services.tm.mainThread);
  function onInputStreamReady() {
    try {
      const length = input.available();
      text += lazy.NetUtil.readInputStreamToString(input, length);
    } catch (error) {
      reject(error);
      return;
    }
    if (text.includes(REQUEST_END)) {
      resolve(text);
    } else if (text.length > MAX_REQUEST_LENGTH) {
      reject(new Error("request-too-long"));
    } else {
      waitForMore();
    }
  }
  waitForMore();
  const timer = lazy.setTimeout(
    () => reject(new Error("request-too-slow")),
    REQUEST_TIME_LIMIT_MS
  );
  return promise.finally(() => lazy.clearTimeout(timer));
}

function parsedRequest(text) {
  const [requestLine] = text.split("\r\n");
  const [method, target] = requestLine.split(" ");
  const host = HOST_LINE.exec(text)?.[1].trim() ?? "";
  return { method, target, host };
}

export class PreviewServer {
  constructor({ isOnline, fileFor }) {
    this.isOnline = isOnline;
    this.fileFor = fileFor;
    this.token = Services.uuid.generateUUID().number.replace(/[{}-]/g, "");
    this.socket = Cc["@mozilla.org/network/server-socket;1"].createInstance(
      Ci.nsIServerSocket
    );
    this.socket.init(ANY_PORT, LOCAL_ONLY, DEFAULT_BACKLOG);
    this.socket.asyncListen(this);
  }

  get host() {
    return `${this.token}.localhost:${this.socket.port}`;
  }

  get origin() {
    return `http://${this.host}`;
  }

  onSocketAccepted(socket, transport) {
    const input = transport
      .openInputStream(0, 0, 0)
      .QueryInterface(Ci.nsIAsyncInputStream);
    const output = transport.openOutputStream(0, 0, 0);
    this.answer(input, output).catch(() => transport.close(Cr.NS_OK));
  }

  onStopListening() {}

  protections(rules) {
    const policies = [this.isOnline ? "" : OFFLINE_RULES, rules].filter(
      Boolean
    );
    return [
      ...(this.isOnline ? [] : ["X-DNS-Prefetch-Control: off"]),
      ...policies.map(policy => `Content-Security-Policy: ${policy}`),
    ];
  }

  async answer(input, output) {
    const { method, target, host } = parsedRequest(await readRequest(input));
    const isAllowed = method === "GET" && host === this.host;
    const file = isAllowed
      ? await this.fileFor(new URL(target, this.origin).pathname)
      : null;
    const body = file?.bytes ?? new Uint8Array();
    const headers = [
      `HTTP/1.1 ${file ? "200 OK" : "404 Not Found"}`,
      `Content-Type: ${file?.type ?? "text/plain"}`,
      `Content-Length: ${body.length}`,
      "Cache-Control: no-store",
      "Connection: close",
      ...this.protections(file?.rules),
    ];
    const head = new TextEncoder().encode(headers.join("\r\n") + REQUEST_END);
    const response = Cc[
      "@mozilla.org/io/multiplex-input-stream;1"
    ].createInstance(Ci.nsIMultiplexInputStream);
    response.appendStream(streamOf(head));
    if (body.length) {
      response.appendStream(streamOf(body));
    }
    lazy.NetUtil.asyncCopy(
      response.QueryInterface(Ci.nsIInputStream),
      output,
      () => input.close()
    );
  }

  close() {
    this.socket.close();
  }
}
