const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const FOLDER_NAME = "meliodas-sync";
const READ_LIMIT_MS = 20 * 1000;

async function inTime(work) {
  let timer = null;
  const limit = new Promise(resolve => {
    timer = lazy.setTimeout(() => resolve(null), READ_LIMIT_MS);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    lazy.clearTimeout(timer);
  }
}

export class FolderStorage {
  constructor({ folder }) {
    this.root = PathUtils.join(folder, FOLDER_NAME);
    this.folder = folder;
  }

  pathOf(path) {
    return path ? PathUtils.join(this.root, ...path.split("/")) : this.root;
  }

  async connect() {
    if (!(await IOUtils.exists(this.folder))) {
      throw new Error("the sync folder can’t be found");
    }
    await IOUtils.makeDirectory(this.root);
  }

  async list(folder) {
    await this.connect();
    const path = this.pathOf(folder);
    if (!(await IOUtils.exists(path))) {
      return [];
    }
    const children = await IOUtils.getChildren(path);
    return children.map(child => PathUtils.filename(child));
  }

  read(path) {
    return inTime(IOUtils.read(this.pathOf(path)).catch(() => null));
  }

  async create(path, bytes) {
    await this.connect();
    const target = this.pathOf(path);
    await IOUtils.makeDirectory(PathUtils.parent(target));
    await IOUtils.write(target, bytes, {
      tmpPath: `${target}.tmp`,
      flush: true,
    });
  }

  async remove(paths) {
    for (const path of paths) {
      await IOUtils.remove(this.pathOf(path), { ignoreAbsent: true });
    }
  }
}
