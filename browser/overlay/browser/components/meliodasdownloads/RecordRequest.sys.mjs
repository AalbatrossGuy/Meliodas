const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;

const BinaryInputStream = Components.Constructor(
  "@mozilla.org/binaryinputstream;1",
  "nsIBinaryInputStream",
  "setInputStream"
);

function createChannel(address, { isPrivate, followsRedirects, container }) {
  const channel = lazy.NetUtil.newChannel({
    uri: address,
    loadingPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    securityFlags:
      Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_SAVEAS_DOWNLOAD,
  });
  channel.loadFlags |=
    Ci.nsIRequest.LOAD_ANONYMOUS |
    Ci.nsIRequest.LOAD_BYPASS_CACHE |
    Ci.nsIRequest.INHIBIT_CACHING;
  if (!followsRedirects) {
    channel.QueryInterface(Ci.nsIHttpChannel).redirectionLimit = 0;
  }
  if (container) {
    channel.loadInfo.originAttributes = { userContextId: container };
  }
  if (isPrivate) {
    channel.loadInfo.originAttributes = { privateBrowsingId: 1 };
    channel.QueryInterface(Ci.nsIPrivateBrowsingChannel).setPrivate(true);
  }
  return channel;
}

function joinChunks(chunks, length) {
  const joined = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) {
    joined.set(chunk, position);
    position += chunk.length;
  }
  return joined;
}

class RecordListener {
  QueryInterface = ChromeUtils.generateQI([
    "nsIStreamListener",
    "nsIRequestObserver",
  ]);

  constructor({ maxBytes, keepsStart, needsHttps }, resolve) {
    this.maxBytes = maxBytes;
    this.keepsStart = keepsStart;
    this.needsHttps = needsHttps;
    this.wasCut = false;
    this.resolve = resolve;
    this.chunks = [];
    this.length = 0;
  }

  onStartRequest() {}

  onDataAvailable(request, stream, offset, count) {
    const room = this.maxBytes - this.length;
    const isTooLong = count > room;
    const wantedCount = Math.min(count, room);
    if (!isTooLong || this.keepsStart) {
      const chunk = new ArrayBuffer(wantedCount);
      new BinaryInputStream(stream).readArrayBuffer(wantedCount, chunk);
      this.chunks.push(new Uint8Array(chunk));
      this.length += wantedCount;
    }
    if (isTooLong) {
      this.wasCut = this.keepsStart;
      request.cancel(Cr.NS_ERROR_FILE_TOO_BIG);
    }
  }

  onStopRequest(request, status) {
    const channel = request.QueryInterface(Ci.nsIHttpChannel);
    const hasArrived = Components.isSuccessCode(status) || this.wasCut;
    const isAllowed = !this.needsHttps || channel.URI.schemeIs("https");
    if (!hasArrived || !isAllowed) {
      this.resolve(null);
      return;
    }
    this.resolve({
      isFound: channel.requestSucceeded,
      status: channel.responseStatus,
      address: channel.URI.spec,
      bytes: joinChunks(this.chunks, this.length),
    });
  }
}

export function requestRecord(
  address,
  {
    accept = "",
    isPrivate = false,
    followsRedirects = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    keepsStart = false,
    needsHttps = true,
    container = 0,
  } = {}
) {
  const { promise, resolve } = Promise.withResolvers();
  const channel = createChannel(address, {
    isPrivate,
    followsRedirects,
    container,
  });
  if (accept) {
    channel
      .QueryInterface(Ci.nsIHttpChannel)
      .setRequestHeader("Accept", accept, false);
  }
  const timer = lazy.setTimeout(
    () => channel.cancel(Cr.NS_ERROR_NET_TIMEOUT),
    timeoutMs
  );
  channel.asyncOpen(
    new RecordListener({ maxBytes, keepsStart, needsHttps }, resolve)
  );
  return promise.finally(() => lazy.clearTimeout(timer));
}

export function textOf({ bytes }) {
  return new TextDecoder().decode(bytes);
}
