import { Previews } from "moz-src:///browser/components/meliodasshelf/Previews.sys.mjs";
import {
  requestJson,
  requestService,
} from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const PAGE_SIZE = 50;
const API_VERSIONS = [10, 9];
const UNSUPPORTED_VERSION = 406;
const PDF = "application/pdf";

export const standInPictures = new Set([
  "150127ec09265a82800d62755363715bd728ae80eeacead35cefc82801cb4f36",
]);

async function isStandIn(picture) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await picture.arrayBuffer()
  );
  return standInPictures.has(new Uint8Array(digest).toHex());
}

function itemFrom(document) {
  const { id, title, archived_file_name, original_file_name } = document;
  const fileName = archived_file_name ?? original_file_name ?? `${title}.pdf`;
  return {
    id,
    name: fileName,
    label: title,
    type: archived_file_name ? PDF : (document.mime_type ?? ""),
    date: Date.parse(document.created) || 0,
    hasPreview: true,
  };
}

export class PaperlessShelf {
  constructor({ address, accessKey }) {
    this.root = `${address}/api/documents`;
    this.accessKey = accessKey;
    this.version = API_VERSIONS[0];
  }

  get headers() {
    return {
      Authorization: `Token ${this.accessKey}`,
      Accept: `application/json; version=${this.version}`,
    };
  }

  async list({ query, next, signal }) {
    const parameters = new URLSearchParams({
      page: next || 1,
      page_size: PAGE_SIZE,
      truncate_content: "true",
      ...(query ? { query } : { ordering: "-added" }),
    });
    try {
      const answer = await requestJson(`${this.root}/?${parameters}`, {
        headers: this.headers,
        signal,
      });
      const following = Number(next || 1) + 1;
      return {
        items: answer.results.map(itemFrom),
        next: answer.next ? String(following) : null,
      };
    } catch (error) {
      if (
        error.status === UNSUPPORTED_VERSION &&
        this.version !== API_VERSIONS.at(-1)
      ) {
        this.version = API_VERSIONS.at(-1);
        return this.list({ query, next, signal });
      }
      throw error;
    }
  }

  request(address, signal) {
    return requestService(`${this.root}/${address}/`, {
      headers: { Authorization: this.headers.Authorization },
      signal,
    });
  }

  async preview(item, signal) {
    const response = await this.request(`${item.id}/thumb`, signal);
    const picture = await response.blob();
    if (item.type !== PDF || !(await isStandIn(picture))) {
      return picture;
    }
    const key = `paperless:${item.id}:${item.date}`;
    const file = { name: "document.pdf" };
    const firstPage = await Previews.of(
      key,
      file,
      () => this.request(`${item.id}/preview`, signal),
      signal
    ).catch(() => null);
    return firstPage ?? picture;
  }

  download({ id }, signal) {
    return this.request(`${id}/download`, signal);
  }
}
