import { EditorProblem } from "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});

export const MIXED_BREAKS = "mixed";

const NEW_FILE_PERMISSIONS = 0o666;
const MAX_FILE_BYTES = 50 * 1000 * 1000;
const BYTE_ORDER_MARK = "\ufeff";
const COPY_COMMAND = "/bin/cp";
const DEFAULT_BREAK = "\n";

function resolvedFile(path) {
  const file = new lazy.FileUtils.File(path);
  if (file.exists()) {
    file.normalize();
  }
  return file;
}

async function digestOf(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest).toHex();
}

function decodeText(bytes) {
  if (bytes.includes(0)) {
    throw new EditorProblem("not-text");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
  } catch {
    throw new EditorProblem("not-text");
  }
}

function lineBreakOf(text) {
  const kinds = new Set(text.match(/\r\n|\r|\n/g));
  if (kinds.size > 1) {
    return MIXED_BREAKS;
  }
  return kinds.values().next().value ?? DEFAULT_BREAK;
}

async function copyWithAttributes(path, destination) {
  const process = await lazy.Subprocess.call({
    command: COPY_COMMAND,
    arguments: ["-p", path, destination],
  });
  const { exitCode } = await process.wait();
  if (exitCode !== 0) {
    throw new EditorProblem("read-only");
  }
}

async function replaceContents(path, bytes) {
  const temporaryPath = `${path}.${Services.uuid.generateUUID().number}.tmp`;
  try {
    await copyWithAttributes(path, temporaryPath);
    await IOUtils.write(temporaryPath, bytes, {
      mode: "overwrite",
      flush: true,
    });
    await IOUtils.move(temporaryPath, path);
  } catch (error) {
    await IOUtils.remove(temporaryPath, { ignoreAbsent: true });
    throw error;
  }
}

async function currentDigest(file) {
  return file.exists() ? digestOf(await IOUtils.read(file.path)) : null;
}

export function textFrom(bytes) {
  const content = decodeText(bytes);
  const hasByteOrderMark = content.startsWith(BYTE_ORDER_MARK);
  const text = hasByteOrderMark ? content.slice(1) : content;
  return { text, hasByteOrderMark, lineBreak: lineBreakOf(text) };
}

export function bytesFrom({ text, hasByteOrderMark }) {
  return new TextEncoder().encode(
    hasByteOrderMark ? BYTE_ORDER_MARK + text : text
  );
}

export const TextFiles = {
  resolvedPath(path) {
    return resolvedFile(path).path;
  },

  async read(path) {
    const file = resolvedFile(path);
    if (!file.exists()) {
      throw new EditorProblem("missing");
    }
    const { type, size } = await IOUtils.stat(file.path);
    if (type !== "regular") {
      throw new EditorProblem("not-text");
    }
    if (size > MAX_FILE_BYTES) {
      throw new EditorProblem("too-large");
    }
    const bytes = await IOUtils.read(file.path);
    return { ...textFrom(bytes), digest: await digestOf(bytes) };
  },

  async digest(path) {
    return currentDigest(resolvedFile(path));
  },

  async write(path, { text, hasByteOrderMark = false, expectedDigest = null }) {
    const file = resolvedFile(path);
    const exists = file.exists();
    if (exists && !file.isWritable()) {
      throw new EditorProblem("read-only");
    }
    if (expectedDigest && exists) {
      const digest = await currentDigest(file);
      if (digest !== expectedDigest) {
        throw new EditorProblem("changed-outside");
      }
    }
    const bytes = bytesFrom({ text, hasByteOrderMark });
    if (exists) {
      await replaceContents(file.path, bytes);
    } else {
      await IOUtils.write(file.path, bytes, { mode: "create" });
      await IOUtils.setPermissions(file.path, NEW_FILE_PERMISSIONS);
    }
    return digestOf(bytes);
  },
};
