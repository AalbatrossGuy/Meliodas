const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  blobAsDataURL: "moz-src:///toolkit/modules/FaviconUtils.sys.mjs",
  getMozRemoteImageURL: "moz-src:///toolkit/modules/FaviconUtils.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
});

const LARGEST_SIDE = 128;
const PICTURE_TYPE = "image/png";
const DRAWING_TYPE = "image/svg+xml";
const DRAWING_START = /^\s*(?:<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!doctype svg[\s\S]*?>|\s)*<svg[\s>]/i;
const DRAWING_START_BYTES = 2048;
const LEAST_EMPTY_SHARE = 0.2;
const DARK_BELOW = 60;
const LIGHT_ABOVE = 205;

const imageTools = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools);

const BinaryInputStream = Components.Constructor(
  "@mozilla.org/binaryinputstream;1",
  "nsIBinaryInputStream",
  "setInputStream"
);

function bytesIn(stream) {
  const length = stream.available();
  const buffer = new ArrayBuffer(length);
  new BinaryInputStream(stream).readArrayBuffer(length, buffer);
  return buffer;
}

function isDrawing(bytes) {
  const start = new TextDecoder().decode(
    bytes.subarray(0, DRAWING_START_BYTES)
  );
  return DRAWING_START.test(start);
}

function redrawInSandbox(address, stretch) {
  const { promise, resolve } = Promise.withResolvers();
  const channel = lazy.NetUtil.newChannel({
    uri: lazy.getMozRemoteImageURL(address, { size: LARGEST_SIDE, stretch }),
    loadingPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    securityFlags: Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_IMAGE,
  });
  lazy.NetUtil.asyncFetch(channel, (stream, status) =>
    resolve(Components.isSuccessCode(status) ? bytesIn(stream) : null)
  );
  return promise;
}

function toneOf(image) {
  const bitmap = bytesIn(
    imageTools.encodeImage(image, "image/bmp", "bpp=32")
  );
  const pixels = new Uint8Array(
    bitmap,
    new DataView(bitmap).getUint32(10, true)
  );
  let brightness = 0;
  let filledCount = 0;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if (pixels[index + 3] > 127) {
      filledCount++;
      brightness +=
        pixels[index] * 0.07 +
        pixels[index + 1] * 0.72 +
        pixels[index + 2] * 0.21;
    }
  }
  const emptyShare = 1 - filledCount / (pixels.length / 4);
  const average = brightness / Math.max(filledCount, 1);
  if (emptyShare < LEAST_EMPTY_SHARE) {
    return "";
  }
  if (average < DARK_BELOW) {
    return "dark";
  }
  return average > LIGHT_ABOVE ? "light" : "";
}

export async function pictureFrom(bytes) {
  const isVector = isDrawing(bytes);
  const type = isVector ? DRAWING_TYPE : PICTURE_TYPE;
  const address = await lazy.blobAsDataURL(new Blob([bytes], { type }));
  const redrawn = await redrawInSandbox(address, isVector);
  if (!redrawn?.byteLength) {
    return null;
  }
  const image = imageTools.decodeImageFromArrayBuffer(redrawn, PICTURE_TYPE);
  const packed = bytesIn(imageTools.encodeImage(image, PICTURE_TYPE));
  return {
    size: image.width,
    tone: toneOf(image),
    picture: await lazy.blobAsDataURL(
      new Blob([packed], { type: PICTURE_TYPE })
    ),
  };
}
