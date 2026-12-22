const { FolderAccess } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/FolderAccess.sys.mjs"
);
const { TextFiles } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs"
);

const RUN_PAGE = "/.meliodas/run.html";
const RUN_SCRIPT = "/.meliodas/run.mjs";
const RUN_WORKER = "/.meliodas/worker.mjs";
export const FINISHED_MARK = "meliodas-run-finished";

const MARKDOWN_MODULE =
  "chrome://browser/content/meliodaseditor/engine/markdown.mjs";
const MARKDOWN_PAGE_START = `<!doctype html>
<meta charset="utf-8">
<style>
  body { max-width: 760px; margin: 24px auto; padding: 0 16px; font: 16px/1.6 system-ui }
  pre, code { background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 6px }
  pre { overflow: auto; padding: 12px }
  img { max-width: 100% }
  table { border-collapse: collapse }
  td, th { border: 1px solid color-mix(in srgb, currentColor 18%, transparent); padding: 4px 10px }
  blockquote { margin-inline: 0; padding-inline-start: 14px; border-inline-start: 3px solid color-mix(in srgb, currentColor 18%, transparent) }
</style>
`;
const UNKNOWN_TYPE = "application/octet-stream";
const MAX_FILE_BYTES = 50 * 1000 * 1000;
const TEXT_TYPES = {
  css: "text/css",
  htm: "text/html",
  html: "text/html",
  js: "text/javascript",
  json: "application/json",
  mjs: "text/javascript",
  svg: "image/svg+xml",
  txt: "text/plain",
};
const RUN_PAGE_TEXT = `<!doctype html>
<title>Run</title>
<script type="module" src="${RUN_SCRIPT}"></script>`;
const RUN_SCRIPT_TEXT = `const worker = new Worker("${RUN_WORKER}", { type: "module" });
worker.addEventListener("error", ({ message }) => {
  if (message) console.error(message);
});`;

function typeOf(name) {
  const extension = name.split(".").pop().toLowerCase();
  if (extension in TEXT_TYPES) {
    return `${TEXT_TYPES[extension]}; charset=utf-8`;
  }
  try {
    return Cc["@mozilla.org/mime;1"]
      .getService(Ci.nsIMIMEService)
      .getTypeFromExtension(extension);
  } catch {
    return UNKNOWN_TYPE;
  }
}

function encodedPath(segments) {
  return `/${segments.map(encodeURIComponent).join("/")}`;
}

function textFile(text, name, rules = "") {
  return {
    bytes: new TextEncoder().encode(text),
    type: typeOf(name),
    rules,
  };
}

export class PreviewSource {
  constructor(workspace, file, onMissing) {
    this.workspace = workspace;
    this.file = file;
    this.onMissing = onMissing;
    this.root = this.rootOf(file);
    this.name = file.name || "draft.html";
    this.entryPath = this.root
      ? encodedPath(
          file.path.slice(this.root.length).split("/").filter(Boolean)
        )
      : encodedPath([this.name]);
  }

  get projectKey() {
    return this.root ?? (this.file.path || this.file.id);
  }

  get runPath() {
    return RUN_PAGE;
  }

  rootOf({ path }) {
    return (
      this.workspace.folders
        .filter(folder => path.startsWith(`${folder}/`))
        .sort((first, second) => second.length - first.length)[0] ?? null
    );
  }

  async fileFor(pathname) {
    if (pathname === RUN_PAGE) {
      return textFile(RUN_PAGE_TEXT, RUN_PAGE);
    }
    if (pathname === RUN_SCRIPT) {
      return textFile(RUN_SCRIPT_TEXT, RUN_SCRIPT);
    }
    if (pathname === RUN_WORKER) {
      return textFile(
        `addEventListener("unhandledrejection", ({ reason }) => console.error(reason));
try { await import("${this.entryPath}"); } catch (error) { console.error(error); }
console.debug("${FINISHED_MARK}");`,
        RUN_WORKER
      );
    }
    if (pathname === this.entryPath) {
      return this.entry();
    }
    const segments = pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const isHidden = segments.some(
      segment => segment.startsWith(".") || segment.includes("/")
    );
    const found = isHidden ? null : await this.linkedFile(segments);
    if (!found && !pathname.endsWith("/favicon.ico")) {
      this.onMissing(segments.join("/"), !this.root);
    }
    return found;
  }

  async entry() {
    const text = this.workspace.textOf(this.file);
    if (this.file.language === "Markdown") {
      const { renderMarkdown } = await import(MARKDOWN_MODULE);
      return textFile(
        MARKDOWN_PAGE_START + renderMarkdown(text),
        "entry.html",
        "script-src 'none'"
      );
    }
    const isScript = this.file.language === "JavaScript";
    return textFile(text, isScript ? "entry.js" : "entry.html");
  }

  async linkedFile(segments) {
    const folder =
      this.root ?? (this.file.path ? PathUtils.parent(this.file.path) : null);
    const path = folder && PathUtils.join(folder, ...segments);
    const name = segments.at(-1);
    const openFile = this.workspace.open.find(file =>
      path ? file.path === path : !file.path && file.name === name
    );
    if (openFile) {
      return textFile(this.workspace.textOf(openFile), name);
    }
    return this.root ? this.fileFromDisk(path, name) : null;
  }

  async fileFromDisk(path, name) {
    try {
      FolderAccess.checkInside(this.root, path);
      const { type, size } = await IOUtils.stat(TextFiles.resolvedPath(path));
      if (type !== "regular" || size > MAX_FILE_BYTES) {
        return null;
      }
      return { bytes: await IOUtils.read(path), type: typeOf(name) };
    } catch {
      return null;
    }
  }
}
