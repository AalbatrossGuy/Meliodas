import { previewKind } from "moz-src:///browser/components/meliodasshelf/PreviewKinds.sys.mjs";
import { Previews } from "moz-src:///browser/components/meliodasshelf/Previews.sys.mjs";
import {
  requestJson,
  requestService,
  ShelfError,
} from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const MAX_MATCHES = 200;

function headersFor({ accessKey }) {
  return { Authorization: `Bearer ${accessKey}`, Accept: "application/json" };
}

export async function libraryFor(address, accessKey) {
  const info = await requestJson(
    `${address}/api/v2.1/via-repo-token/repo-info/`,
    { headers: headersFor({ accessKey }) }
  );
  if (!info.repo_id) {
    throw new ShelfError("unexpected-answer");
  }
  return { id: info.repo_id, name: info.repo_name, accessKey };
}

export class SeafileShelf {
  constructor({ address, libraries }) {
    this.address = address;
    this.root = `${address}/api/v2.1/via-repo-token`;
    this.libraries = libraries;
    this.allFiles = new Map();
  }

  libraryItems() {
    return this.libraries.map(({ id, name }) => ({
      id,
      name,
      isFolder: true,
      folder: { libraryId: id, path: "/" },
    }));
  }

  itemFrom(library, entry) {
    const { name, type, mtime, size, parent_dir = "/" } = entry;
    const path = `${parent_dir.replace(/\/+$/, "")}/${name}`;
    const isFolder = type === "dir";
    return {
      id: `${library.id}${path}`,
      name,
      type: "",
      size,
      date: Date.parse(mtime) || 0,
      isFolder,
      hasPreview: !isFolder && Boolean(previewKind({ name, size })),
      path,
      libraryId: library.id,
      ...(isFolder ? { folder: { libraryId: library.id, path } } : {}),
    };
  }

  library(id) {
    return this.libraries.find(library => library.id === id);
  }

  async entries(library, parameters, signal) {
    const { dirent_list } = await requestJson(
      `${this.root}/dir/?${new URLSearchParams(parameters)}`,
      { headers: headersFor(library), signal }
    );
    return dirent_list.map(entry => this.itemFrom(library, entry));
  }

  filesIn(library, signal) {
    if (!this.allFiles.has(library.id)) {
      const files = this.entries(
        library,
        { path: "/", recursive: "1", type: "f" },
        signal
      );
      files.catch(() => this.allFiles.delete(library.id));
      this.allFiles.set(library.id, files);
    }
    return this.allFiles.get(library.id);
  }

  async find(query, signal) {
    const words = query.toLowerCase().split(/\s+/);
    const files = await Promise.all(
      this.libraries.map(library => this.filesIn(library, signal))
    );
    const items = files
      .flat()
      .filter(({ name }) =>
        words.every(word => name.toLowerCase().includes(word))
      )
      .toSorted((first, second) => second.date - first.date);
    return { items: items.slice(0, MAX_MATCHES), next: null };
  }

  async list({ query, folder, signal }) {
    if (query) {
      return this.find(query, signal);
    }
    const hasOneLibrary = this.libraries.length === 1;
    if (!folder && !hasOneLibrary) {
      return { items: this.libraryItems(), next: null };
    }
    const { libraryId, path } = folder ?? {
      libraryId: this.libraries[0].id,
      path: "/",
    };
    const items = await this.entries(this.library(libraryId), { path }, signal);
    return { items, next: null };
  }

  preview(item, signal) {
    const key = `seafile:${item.id}:${item.date}`;
    return Previews.of(key, item, () => this.download(item, signal), signal);
  }

  async download({ libraryId, path }, signal) {
    const library = this.library(libraryId);
    const link = await requestJson(
      `${this.root}/download-link/?${new URLSearchParams({ path })}`,
      { headers: headersFor(library), signal }
    );
    if (URL.parse(link)?.origin !== new URL(this.address).origin) {
      throw new ShelfError("unexpected-answer");
    }
    return requestService(link, { signal });
  }
}
