import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const KEY_LENGTH = 32;
const VECTOR_LENGTH = 12;
const SEALING_PURPOSE = "meliodas-saved-pages-seal-v1";
const ADDRESS_PURPOSE = "meliodas-saved-pages-address-v1";

const keyFile = new EncryptedFile("meliodas-pages-key.json");
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function derive(secret, purpose, algorithm, usages) {
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: textEncoder.encode(purpose),
    },
    secret,
    algorithm,
    false,
    usages
  );
}

async function loadSecret(onLostKey) {
  const hadKey = await IOUtils.exists(keyFile.path);
  const { key } = await keyFile.read();
  if (key) {
    return Uint8Array.fromBase64(key);
  }
  if (hadKey) {
    await onLostKey();
  }
  const secret = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
  await keyFile.write({ key: secret.toBase64() });
  return secret;
}

async function loadKeys(onLostKey) {
  const secret = await crypto.subtle.importKey(
    "raw",
    await loadSecret(onLostKey),
    "HKDF",
    false,
    ["deriveKey"]
  );
  const [sealing, address] = await Promise.all([
    derive(secret, SEALING_PURPOSE, { name: "AES-GCM", length: 256 }, [
      "encrypt",
      "decrypt",
    ]),
    derive(
      secret,
      ADDRESS_PURPOSE,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      ["sign"]
    ),
  ]);
  return { sealing, address };
}

function algorithm(label, iv) {
  return { name: "AES-GCM", iv, additionalData: textEncoder.encode(label) };
}

export const PageCipher = {
  loading: null,

  isLocked() {
    const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(
      Ci.nsIPKCS11Token
    );
    return !this.loading && token.hasPassword && !token.isLoggedIn;
  },

  keys(onLostKey = () => {}) {
    return (this.loading ??= loadKeys(onLostKey).catch(error => {
      this.loading = null;
      throw error;
    }));
  },

  async seal(label, bytes) {
    const { sealing } = await this.keys();
    const iv = crypto.getRandomValues(new Uint8Array(VECTOR_LENGTH));
    const sealed = await crypto.subtle.encrypt(
      algorithm(label, iv),
      sealing,
      bytes
    );
    const joined = new Uint8Array(VECTOR_LENGTH + sealed.byteLength);
    joined.set(iv);
    joined.set(new Uint8Array(sealed), VECTOR_LENGTH);
    return joined;
  },

  async open(label, sealed) {
    const { sealing } = await this.keys();
    const bytes = await crypto.subtle.decrypt(
      algorithm(label, sealed.subarray(0, VECTOR_LENGTH)),
      sealing,
      sealed.subarray(VECTOR_LENGTH)
    );
    return new Uint8Array(bytes);
  },

  sealFields(label, fields) {
    return this.seal(label, textEncoder.encode(JSON.stringify(fields)));
  },

  async openFields(label, sealed) {
    return JSON.parse(textDecoder.decode(await this.open(label, sealed)));
  },

  async hiddenAddress(addressKey) {
    const { address } = await this.keys();
    const signature = await crypto.subtle.sign(
      "HMAC",
      address,
      textEncoder.encode(addressKey)
    );
    return new Uint8Array(signature).toBase64();
  },
};
