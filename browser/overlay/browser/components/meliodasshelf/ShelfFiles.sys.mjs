import { ShelfError } from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  DownloadPaths: "resource://gre/modules/DownloadPaths.sys.mjs",
});

const FOLDER_NAME = "meliodas-shelf-copies";

function rootFolder() {
  return PathUtils.join(PathUtils.localProfileDir, FOLDER_NAME);
}

function removeAll() {
  return IOUtils.remove(rootFolder(), { recursive: true, ignoreAbsent: true });
}

export const ShelfFiles = {
  init() {
    lazy.AsyncShutdown.profileBeforeChange.addBlocker(
      "Home shelf: deleting temporary copies",
      removeAll
    );
    removeAll().catch(console.error);
  },

  async pathFor(fileName) {
    const folder = PathUtils.join(
      rootFolder(),
      Services.uuid.generateUUID().toString().slice(1, -1)
    );
    await IOUtils.makeDirectory(folder, { permissions: 0o700 });
    const safeName = lazy.DownloadPaths.sanitize(fileName) || "file";
    return PathUtils.join(folder, safeName);
  },

  async save(response, fileName, { onProgress, signal }) {
    const path = await this.pathFor(fileName);
    const expected = Number(response.headers.get("Content-Length")) || 0;
    const reader = response.body.getReader();
    let received = 0;
    await IOUtils.write(path, new Uint8Array(0));
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          return path;
        }
        await IOUtils.write(path, value, { mode: "append" });
        received += value.length;
        onProgress?.(expected ? received / expected : 0);
      }
    } catch {
      await this.discard(path);
      throw new ShelfError(signal?.aborted ? "cancelled" : "unreachable");
    }
  },

  async writeBeside(path, fileName, blob) {
    const target = PathUtils.join(
      PathUtils.parent(path),
      lazy.DownloadPaths.sanitize(fileName) || "file"
    );
    await IOUtils.write(target, new Uint8Array(await blob.arrayBuffer()));
    if (target !== path) {
      await IOUtils.remove(path, { ignoreAbsent: true });
    }
    return target;
  },

  discard(path) {
    return IOUtils.remove(PathUtils.parent(path), {
      recursive: true,
      ignoreAbsent: true,
    });
  },
};
