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
const MAX_DECODED_LENGTH = 8 * 1024 * 1024;
const COMPRESSED_SLICE_BYTES = 16 * 1024;
const MAX_LAYERS = 3;
const MAX_BASE64_TOKENS = 200;
const BASE64_TOKEN = /(?<![\w+/-])[\w+/-]{40,}={0,2}/g;
const PERCENT_SEQUENCE = /(?:%[0-9a-f]{2})+/gi;
const UNICODE_ESCAPE = /\\u([0-9a-f]{4})/gi;
const TEXT_KEPT_AROUND = 512;
const TOKEN_CHARACTERS = new Set(
  Array.from({ length: 128 }, (_, code) => code).filter(code =>
    /[\w+/%=\\-]/.test(String.fromCharCode(code))
  )
);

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

function decompress(bytes, compression, maxLength) {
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
      const wanted = Math.min(count, maxLength - length);
      if (wanted <= 0) {
        throw Components.Exception("", Cr.NS_ERROR_ABORT);
      }
      chunks.push(new BinaryInputStream(stream).readBytes(wanted));
      length += wanted;
    },
  };
  const converter = Cc["@mozilla.org/streamConverters;1"]
    .getService(Ci.nsIStreamConverterService)
    .asyncConvertData(compression, "uncompressed", listener, null);
  const { buffer, byteOffset, byteLength } = bytes;
  try {
    converter.onStartRequest(null);
    for (
      let offset = 0;
      offset < byteLength && length < maxLength;
      offset += COMPRESSED_SLICE_BYTES
    ) {
      const size = Math.min(COMPRESSED_SLICE_BYTES, byteLength - offset);
      const start = byteOffset + offset;
      const slice = new ArrayBufferInputStream(buffer, start, size);
      converter.onDataAvailable(null, slice, offset, size);
    }
    converter.onStopRequest(null, Cr.NS_OK);
  } catch {
    return chunks.join("");
  }
  return chunks.join("");
}

function textOfBytes(bytes, maxLength) {
  const compression = compressionOf(bytes);
  return compression
    ? decompress(bytes, compression, maxLength)
    : bytesToText(bytes.subarray(0, maxLength));
}

function spend(budget, text) {
  const kept = text.slice(0, Math.max(0, budget.left));
  budget.left -= kept.length;
  return kept;
}

function binaryToBytes(binary) {
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function tokenEdge(text, from, step) {
  let index = from;
  while (TOKEN_CHARACTERS.has(text.charCodeAt(index))) {
    index += step;
  }
  return index;
}

function partsAround(text, sequence) {
  const parts = [];
  for (const { index, 0: found } of text.matchAll(sequence)) {
    const last = parts.at(-1);
    if (last && index < last.tokenEnd) {
      continue;
    }
    const tokenEnd = tokenEdge(text, index + found.length, 1);
    const end = tokenEnd + TEXT_KEPT_AROUND;
    const start = tokenEdge(text, index, -1) - TEXT_KEPT_AROUND;
    if (last && start <= last.end) {
      Object.assign(last, { end, tokenEnd });
    } else {
      parts.push({ start: Math.max(0, start), end, tokenEnd });
    }
  }
  return parts.map(({ start, end }) => text.slice(start, end));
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

function decodeBase64(token, budget) {
  if (budget.left <= 0) {
    return "";
  }
  try {
    const standard = token
      .replace(/=+$/, "")
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const bytes = Uint8Array.fromBase64(standard);
    return spend(budget, textOfBytes(bytes, budget.left));
  } catch {
    return "";
  }
}

function decodeUnicodeEscapes(text) {
  return text.replace(UNICODE_ESCAPE, (_match, code) =>
    String.fromCharCode(parseInt(code, 16))
  );
}

function nextLayer(text, budget) {
  if (budget.left <= 0) {
    return [];
  }
  const layers = [
    ...partsAround(text, PERCENT_SEQUENCE).map(decodePercent),
    ...partsAround(text, UNICODE_ESCAPE).map(decodeUnicodeEscapes),
  ].map(part => spend(budget, part));
  const tokens = text.match(BASE64_TOKEN) ?? [];
  if (tokens.length <= MAX_BASE64_TOKENS) {
    layers.push(...tokens.map(token => decodeBase64(token, budget)));
  }
  return layers.filter(Boolean);
}

function withDecodedLayers(texts) {
  const all = [...texts];
  const budget = { left: MAX_DECODED_LENGTH };
  let current = texts;
  for (let layer = 0; layer < MAX_LAYERS && current.length; layer++) {
    current = current.flatMap(text => nextLayer(text, budget));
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
  return joined.length ? [textOfBytes(joined, MAX_TEXT_LENGTH)] : [];
}

function limited(texts) {
  return withDecodedLayers(texts.map(text => text.slice(0, MAX_TEXT_LENGTH)));
}

export function textsOfRequest(channel) {
  return limited([channel.URI.spec, ...bodyTexts(channel)]);
}

export function textsOfMessage(binary) {
  const bytes = binaryToBytes(binary.slice(0, MAX_TEXT_LENGTH));
  return limited([textOfBytes(bytes, MAX_TEXT_LENGTH)]);
}
