import { previewKind } from "moz-src:///browser/components/meliodasshelf/PreviewKinds.sys.mjs";
import { Previews } from "moz-src:///browser/components/meliodasshelf/Previews.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DownloadHistory: "resource://gre/modules/DownloadHistory.sys.mjs",
});

const MAX_RECENT = 60;

export async function localItem(path) {
  const { type, size, lastModified } = await IOUtils.stat(path);
  if (type !== "regular") {
    return null;
  }
  const name = PathUtils.filename(path);
  return {
    id: path,
    path,
    name,
    type: "",
    size,
    date: lastModified,
    isLocal: true,
    hasPreview: Boolean(previewKind({ name, size })),
  };
}

async function recentDownloads() {
  const history = await lazy.DownloadHistory.getList({
    maxHistoryResults: MAX_RECENT,
  });
  const paths = (await history.getAll())
    .filter(({ succeeded, target }) => succeeded && target.path)
    .toSorted((first, second) => second.endTime - first.endTime)
    .map(({ target }) => target.path);
  const found = await Promise.allSettled([...new Set(paths)].map(localItem));
  return found.map(({ value }) => value).filter(Boolean);
}

export class LocalShelf {
  async list({ query }) {
    this.recent ??= recentDownloads();
    const words = query.toLowerCase().split(/\s+/);
    const items = (await this.recent).filter(({ name }) =>
      words.every(word => name.toLowerCase().includes(word))
    );
    return { items, next: null };
  }

  preview(item, signal) {
    const key = `computer:${item.id}:${item.date}`;
    return Previews.of(key, item, () => this.download(item), signal);
  }

  async download({ path, size }) {
    return new Response(await File.createFromFileName(path), {
      headers: { "Content-Length": size },
    });
  }
}
