const SIGNATURE_PACKET = 2;
const SUPPORTED_VERSION = 4;
const BINARY_DOCUMENT = 0;
const RSA = 1;
const HASH_NAMES = { 8: "SHA-256", 10: "SHA-512" };
const RSA_EXPONENT = "AQAB";
const SIGNED_HEADER_BYTES = 6;
const BASE64URL = { alphabet: "base64url" };

class ByteReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.position = 0;
  }

  get isDone() {
    return this.position >= this.bytes.length;
  }

  take(count) {
    const end = this.position + count;
    if (end > this.bytes.length) {
      throw new RangeError("signature is cut short");
    }
    const taken = this.bytes.subarray(this.position, end);
    this.position = end;
    return taken;
  }

  number(byteCount) {
    return this.take(byteCount).reduce((total, byte) => total * 256 + byte, 0);
  }
}

function joinBytes(...parts) {
  const joined = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0)
  );
  let position = 0;
  for (const part of parts) {
    joined.set(part, position);
    position += part.length;
  }
  return joined;
}

function armoredBytes(text) {
  const body = text.match(
    /-----BEGIN PGP SIGNATURE-----\r?\n(?:[^\r\n]+\r?\n)*\r?\n([A-Za-z0-9+/=\s]+?)\r?\n(?:=[A-Za-z0-9+/]{4}\r?\n)?-----END PGP SIGNATURE-----/
  )?.[1];
  if (!body) {
    throw new Error("no signature found");
  }
  return Uint8Array.fromBase64(body);
}

function packetLength(reader, header) {
  const isNewFormat = Boolean(header & 0x40);
  if (!isNewFormat) {
    return reader.number([1, 2, 4][header & 3]);
  }
  const first = reader.number(1);
  if (first < 192) {
    return first;
  }
  if (first < 224) {
    return (first - 192) * 256 + reader.number(1) + 192;
  }
  if (first === 255) {
    return reader.number(4);
  }
  throw new Error("unsupported packet length");
}

function* signaturePackets(bytes) {
  const reader = new ByteReader(bytes);
  while (!reader.isDone) {
    const header = reader.number(1);
    const kind = header & 0x40 ? header & 0x3f : (header >> 2) & 0x0f;
    const body = reader.take(packetLength(reader, header));
    if (kind === SIGNATURE_PACKET) {
      yield body;
    }
  }
}

function parseSignature(packet) {
  const reader = new ByteReader(packet);
  const [version, documentType, algorithm, hash] = reader.take(4);
  const isSupported =
    version === SUPPORTED_VERSION &&
    documentType === BINARY_DOCUMENT &&
    algorithm === RSA &&
    hash in HASH_NAMES;
  if (!isSupported) {
    return null;
  }
  const hashedLength = reader.number(2);
  reader.take(hashedLength);
  reader.take(reader.number(2));
  reader.take(2);
  const signedHeader = packet.subarray(0, SIGNED_HEADER_BYTES + hashedLength);
  const signatureBytes = reader.take(Math.ceil(reader.number(2) / 8));
  return { hashName: HASH_NAMES[hash], signedHeader, signatureBytes };
}

function signedBytes(listBytes, signedHeader) {
  const { length } = signedHeader;
  const trailer = [SUPPORTED_VERSION, 0xff, 0, 0, length >> 8, length & 0xff];
  return joinBytes(listBytes, signedHeader, new Uint8Array(trailer));
}

async function isValidFor(modulus, signature, listBytes) {
  const { hashName, signedHeader, signatureBytes } = signature;
  const keyLength = Uint8Array.fromBase64(modulus, BASE64URL).length;
  if (signatureBytes.length > keyLength) {
    return false;
  }
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: modulus, e: RSA_EXPONENT },
    { name: "RSASSA-PKCS1-v1_5", hash: hashName },
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    joinBytes(new Uint8Array(keyLength - signatureBytes.length), signatureBytes),
    signedBytes(listBytes, signedHeader)
  );
}

export async function isSignedByAny(keys, listBytes, signatureText) {
  let signatures;
  try {
    const packets = [...signaturePackets(armoredBytes(signatureText))];
    signatures = packets.map(parseSignature).filter(Boolean);
  } catch {
    return false;
  }
  const checks = signatures.flatMap(signature =>
    Object.values(keys).map(modulus =>
      isValidFor(modulus, signature, listBytes)
    )
  );
  return (await Promise.all(checks)).includes(true);
}
