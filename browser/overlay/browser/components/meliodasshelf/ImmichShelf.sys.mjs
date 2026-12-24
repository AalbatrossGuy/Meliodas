import {
  requestJson,
  requestService,
  ShelfError,
} from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const PAGE_SIZE = 60;
const FILE_NAME_LIKE = /[._]|\d{3}/;
const NEEDED_PERMISSIONS = ["asset.read", "asset.view", "asset.download"];

function itemFrom({ id, originalFileName, originalMimeType, localDateTime }) {
  return {
    id,
    name: originalFileName,
    type: originalMimeType ?? "",
    date: Date.parse(localDateTime) || 0,
    hasPreview: true,
  };
}

export class ImmichShelf {
  constructor({ address, accessKey }) {
    this.root = `${address}/api`;
    this.headers = { "x-api-key": accessKey, Accept: "application/json" };
  }

  async check() {
    const { permissions } = await requestJson(`${this.root}/api-keys/me`, {
      headers: this.headers,
    });
    const isEnough =
      permissions?.includes("all") ||
      NEEDED_PERMISSIONS.every(name => permissions?.includes(name));
    if (!isEnough) {
      throw new ShelfError("not-allowed");
    }
  }

  async search(kind, body, signal) {
    const { assets } = await requestJson(`${this.root}/search/${kind}`, {
      method: "POST",
      headers: { ...this.headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    return { items: assets.items.map(itemFrom), next: assets.nextCursor };
  }

  list({ query, next, signal }) {
    const page = { size: PAGE_SIZE, ...(next ? { cursor: next } : {}) };
    if (!query) {
      return this.search("metadata", { ...page, order: "desc" }, signal);
    }
    return FILE_NAME_LIKE.test(query)
      ? this.search("metadata", { ...page, originalFileName: query }, signal)
      : this.search("smart", { ...page, query }, signal);
  }

  async picture({ id }, size, signal) {
    const response = await requestService(
      `${this.root}/assets/${id}/thumbnail?size=${size}`,
      { headers: this.headers, signal }
    );
    return response.blob();
  }

  preview(item, signal) {
    return this.picture(item, "thumbnail", signal);
  }

  largePreview(item, signal) {
    return this.picture(item, "preview", signal);
  }

  download({ id }, signal) {
    return requestService(`${this.root}/assets/${id}/original?edited=true`, {
      headers: this.headers,
      signal,
    });
  }

  downloadConverted({ id }, signal) {
    return requestService(`${this.root}/assets/${id}/thumbnail?size=fullsize`, {
      headers: this.headers,
      signal,
    });
  }
}
