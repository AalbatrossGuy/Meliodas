import { EditorProblem } from "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs";
import { TextFiles } from "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});

const BIN_COMMAND = "/usr/bin/trash";
const HIDDEN_NAMES = [".DS_Store"];
const RENAME_SUFFIX = ".meliodas-rename";

function isWithin(folder, path) {
  return path === folder || path.startsWith(`${folder}/`);
}

function checkInside(root, path) {
  const folder = TextFiles.resolvedPath(root);
  if (!isWithin(folder, TextFiles.resolvedPath(path))) {
    throw new EditorProblem("outside-folder");
  }
}

function checkEntry(root, path) {
  if (path === root) {
    throw new EditorProblem("outside-folder");
  }
  checkInside(root, PathUtils.parent(path));
}

function checkedName(name) {
  const trimmed = name.trim();
  if (!trimmed || [".", ".."].includes(trimmed) || /[/\0]/.test(trimmed)) {
    throw new EditorProblem("bad-name");
  }
  return trimmed;
}

async function newPath(folder, name) {
  const path = PathUtils.join(folder, checkedName(name));
  if (await IOUtils.exists(path)) {
    throw new EditorProblem("name-taken");
  }
  return path;
}

async function entryAt(path) {
  const { type } = await IOUtils.stat(path).catch(() => ({ type: "other" }));
  return {
    path,
    name: PathUtils.filename(path),
    isFolder: type === "directory",
  };
}

function compareEntries(first, second) {
  return (
    second.isFolder - first.isFolder ||
    first.name.localeCompare(second.name, undefined, { numeric: true })
  );
}

async function changeLetterCase(path, destination) {
  const between = path + RENAME_SUFFIX;
  await IOUtils.move(path, between, { noOverwrite: true });
  const isTaken = await IOUtils.exists(destination);
  await IOUtils.move(between, isTaken ? path : destination, {
    noOverwrite: true,
  });
  if (isTaken) {
    throw new EditorProblem("name-taken");
  }
}

export const FolderAccess = {
  checkInside,

  async list(root, folder) {
    checkInside(root, folder);
    const paths = await IOUtils.getChildren(folder);
    const entries = await Promise.all(
      paths
        .filter(path => !HIDDEN_NAMES.includes(PathUtils.filename(path)))
        .map(entryAt)
    );
    return entries.sort(compareEntries);
  },

  async createFile(root, folder, name) {
    checkInside(root, folder);
    const path = await newPath(folder, name);
    await TextFiles.write(path, { text: "" });
    return path;
  },

  async createFolder(root, folder, name) {
    checkInside(root, folder);
    const path = await newPath(folder, name);
    await IOUtils.makeDirectory(path, { ignoreExisting: false });
    return path;
  },

  async rename(root, path, name) {
    checkEntry(root, path);
    const oldName = PathUtils.filename(path);
    const newName = checkedName(name);
    if (newName === oldName) {
      return path;
    }
    const folder = PathUtils.parent(path);
    const destination = PathUtils.join(folder, newName);
    if (newName.toLowerCase() === oldName.toLowerCase()) {
      await changeLetterCase(path, destination);
      return destination;
    }
    await newPath(folder, newName);
    await IOUtils.move(path, destination, { noOverwrite: true });
    return destination;
  },

  async moveToBin(root, path) {
    checkEntry(root, path);
    const isAvailable = await IOUtils.exists(BIN_COMMAND);
    if (!isAvailable) {
      throw new EditorProblem("no-bin");
    }
    const process = await lazy.Subprocess.call({
      command: BIN_COMMAND,
      arguments: [path],
    });
    const { exitCode } = await process.wait();
    if (exitCode !== 0 || (await IOUtils.exists(path))) {
      throw new EditorProblem("no-bin");
    }
  },
};
