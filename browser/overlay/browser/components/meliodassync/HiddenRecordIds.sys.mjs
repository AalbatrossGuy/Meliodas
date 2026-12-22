import { toBase64Url } from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

const textEncoder = new TextEncoder();

export class HiddenRecordIds {
  constructor(prefix, context, key) {
    this.prefix = prefix;
    this.context = context;
    this.key = key;
  }

  static async create(rootKey, prefix, context) {
    const key = await crypto.subtle.importKey(
      "raw",
      rootKey,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    return new HiddenRecordIds(prefix, context, key);
  }

  async idFor(...parts) {
    const signature = await crypto.subtle.sign(
      "HMAC",
      this.key,
      textEncoder.encode([this.context, ...parts].join("\n"))
    );
    return this.prefix + toBase64Url(new Uint8Array(signature));
  }
}
