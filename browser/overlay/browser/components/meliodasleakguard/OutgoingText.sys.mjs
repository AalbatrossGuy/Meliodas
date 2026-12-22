import { WebRequestUpload } from "resource://gre/modules/WebRequestUpload.sys.mjs";

const BinaryInputStream = Components.Constructor(
  "@mozilla.org/binaryinputstream;1",
  "nsIBinaryInputStream",
  "setInputStream"
);
const ArrayBufferInputStream = Components.Constructor(
  "@mozilla.org/io/arraybuffer-input-stream;1",
  "nsIArrayBufferInputStream",
  "setData"
);

const MAX_TEXT_LENGTH = 4 * 1024 * 1024;
const MAX_LAYERS = 3;
const MAX_BASE64_TOKENS = 200;
const BASE64_TOKEN = /(?<![\w+/-])[\w+/-]{40,}={0,2}/g;
const PERCENT_ENCODED = /%[0-9a-f]{2}/i;
const PERCENT_SEQUENCE = /(?:%[0-9a-f]{2})+/gi;
const UNICODE_ESCAPE = /\\u([0-9a-f]{4})/gi;

function bytesToText(bytes) {
  return new TextDecoder().decode(bytes);
}

function compressionOf(bytes) {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return "gzip";
  }
  const isZlib = bytes[0] === 0x78 && ((bytes[0] << 8) | bytes[1]) % 31 === 0;
  return isZlib ? "deflate" : null;
}

function decompress(bytes, compression) {
  const chunks = [];
  let length = 0;
  const listener = {
    QueryInterface: ChromeUtils.generateQI([
      "nsIStreamListener",
      "nsIRequestObserver",
    ]),
    onStartRequest() {},
    onStopRequest() {},
    onDataAvailable(_request, stream, _offset, count) {
      const chunk = new BinaryInputStream(stream).readBytes(count);
      length += count;
      if (length <= MAX_TEXT_LENGTH) {
        chunks.push(chunk);
      }
    },
  };
  const converter = Cc["@mozilla.org/streamConverters;1"]
    .getService(Ci.nsIStreamConverterService)
    .asyncConvertData(compression, "uncompressed", listener, null);
  const { buffer, byteOffset, byteLength } = bytes;
  const stream = new ArrayBufferInputStream(buffer, byteOffset, byteLength);
  try {
    converter.onStartRequest(null);
    converter.onDataAvailable(null, stream, 0, byteLength);
    converter.onStopRequest(null, Cr.NS_OK);
  } catch {
    return chunks.join("");
  }
  return chunks.join("");
}

function textOfBytes(bytes) {
  const compression = compressionOf(bytes);
  return compression ? decompress(bytes, compression) : bytesToText(bytes);
}

function binaryToBytes(binary) {
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodePercent(text) {
  return text.replace(PERCENT_SEQUENCE, sequence => {
    const bytes = sequence
      .slice(1)
      .split("%")
      .map(pair => parseInt(pair, 16));
    return bytesToText(new Uint8Array(bytes));
  });
}

function decodeBase64(token) {
  try {
    const standard = token
      .replace(/=+$/, "")
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    return textOfBytes(binaryToBytes(atob(standard)));
  } catch {
    return "";
  }
}

function nextLayer(text) {
  const layers = [];
  if (PERCENT_ENCODED.test(text)) {
    layers.push(decodePercent(text));
  }
  if (text.includes("\\u")) {
    layers.push(
      text.replace(UNICODE_ESCAPE, (_match, code) =>
        String.fromCharCode(parseInt(code, 16))
      )
    );
  }
  const tokens = text.match(BASE64_TOKEN) ?? [];
  if (tokens.length <= MAX_BASE64_TOKENS) {
    layers.push(...tokens.map(decodeBase64).filter(Boolean));
  }
  return layers;
}

function withDecodedLayers(texts) {
  const all = [...texts];
  let current = texts;
  for (let layer = 0; layer < MAX_LAYERS && current.length; layer++) {
    current = current.flatMap(nextLayer);
    all.push(...current);
  }
  return all;
}

function bodyTexts(channel) {
  const body = WebRequestUpload.createRequestBody(channel);
  if (body?.formData) {
    return [Object.entries(body.formData).flat(2).join("\n")];
  }
  const chunks = (body?.raw ?? []).filter(({ bytes }) => bytes);
  const joined = new Uint8Array(
    chunks.reduce((total, { bytes }) => total + bytes.byteLength, 0)
  );
  let offset = 0;
  for (const { bytes } of chunks) {
    joined.set(new Uint8Array(bytes), offset);
    offset += bytes.byteLength;
  }
  return joined.length ? [textOfBytes(joined)] : [];
}

function limited(texts) {
  return withDecodedLayers(texts.map(text => text.slice(0, MAX_TEXT_LENGTH)));
}

export function textsOfRequest(channel) {
  return limited([channel.URI.spec, ...bodyTexts(channel)]);
}

export function textsOfMessage(binary) {
  return limited([textOfBytes(binaryToBytes(binary))]);
}
