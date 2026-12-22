import { ShelfError } from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  DownloadPaths: "resource://gre/modules/DownloadPaths.sys.mjs",
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
});

const FOLDER_NAME = "meliodas-shelf-copies";
const SPACE_KEPT_FREE_BYTES = 512 * 1024 * 1024;

function rootFolder() {
  return PathUtils.join(PathUtils.localProfileDir, FOLDER_NAME);
}

function roomIn(folderPath) {
  const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  folder.initWithPath(folderPath);
  return folder.diskSpaceAvailable - SPACE_KEPT_FREE_BYTES;
}

const sourceFolders = new Map();

function removeAll() {
  return IOUtils.remove(rootFolder(), { recursive: true, ignoreAbsent: true });
}

export const ShelfFiles = {
  lastPickedFolder: null,

  rememberSource(copyFolder, sourcePath) {
    sourceFolders.set(copyFolder, sourcePath);
  },

  folderToShow(folder) {
    if (!folder?.path.startsWith(rootFolder())) {
      return folder;
    }
    const source = sourceFolders.get(folder.path) ?? this.lastPickedFolder;
    return source ? new lazy.FileUtils.File(source) : null;
  },

  init() {
    lazy.AsyncShutdown.profileBeforeChange.addBlocker(
      "Home shelf: deleting temporary copies",
      removeAll
    );
    removeAll().catch(console.error);
  },

  async freshFolder() {
    const folder = PathUtils.join(
      rootFolder(),
      Services.uuid.generateUUID().toString().slice(1, -1)
    );
    await IOUtils.makeDirectory(folder, { permissions: 0o700 });
    return folder;
  },

  async pathFor(fileName) {
    const folder = await this.freshFolder();
    const safeName = lazy.DownloadPaths.sanitize(fileName) || "file";
    return PathUtils.join(folder, safeName);
  },

  async save(response, fileName, { onProgress, signal }) {
    const path = await this.pathFor(fileName);
    const expected = Number(response.headers.get("Content-Length")) || 0;
    const room = roomIn(PathUtils.parent(path));
    const reader = response.body.getReader();
    let received = 0;
    await IOUtils.write(path, new Uint8Array(0));
    try {
      while (Math.max(received, expected) <= room) {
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
    await reader.cancel().catch(() => null);
    await this.discard(path);
    throw new ShelfError("no-room");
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

  async discard(path) {
    const folder = PathUtils.parent(path);
    if (PathUtils.parent(folder) !== rootFolder()) {
      throw new ShelfError("not-a-copy");
    }
    await IOUtils.remove(folder, { recursive: true, ignoreAbsent: true });
  },
};
