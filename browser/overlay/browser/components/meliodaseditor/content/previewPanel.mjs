import {
  FINISHED_MARK,
  PreviewSource,
} from "chrome://browser/content/meliodaseditor/previewSource.mjs";

const { PreviewContainers } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/PreviewContainers.sys.mjs"
);
const { PreviewGuard } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/PreviewGuard.sys.mjs"
);
const { PreviewServer } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/PreviewServer.sys.mjs"
);

const REFRESH_DELAY_MS = 400;
const MAX_OUTPUT_LINES = 500;
const MAX_DETAIL_LENGTH = 200;
const BLOCKS_POPUPS = 0x2;
const BLOCKS_DIALOGS = 0x800;
const BLOCKS_DOWNLOADS = 0x10000;
const BLOCKS_OTHER_APPS = 0x40000;
const FRAME_RULES =
  BLOCKS_POPUPS | BLOCKS_DIALOGS | BLOCKS_DOWNLOADS | BLOCKS_OTHER_APPS;

const element = id => document.getElementById(id);

function createFrame(address, userContextId) {
  const frame = document.createXULElement("browser");
  const attributes = {
    type: "content",
    remote: "true",
    remoteType: ChromeUtils.predictRemoteTypeForURI(address, {
      userContextId,
    }),
    maychangeremoteness: "true",
    disableglobalhistory: "true",
    messagemanagergroup: "meliodas-previews",
    usercontextid: userContextId,
  };
  for (const [name, value] of Object.entries(attributes)) {
    frame.setAttribute(name, value);
  }
  frame.id = "preview-frame";
  return frame;
}

export class PreviewPanel {
  constructor(workspace) {
    this.workspace = workspace;
    this.mode = null;
    this.source = null;
    this.server = null;
    this.frame = null;
    this.userContextId = 0;
    this.refreshTimer = null;
    this.reported = new Set();
    element("internet").addEventListener("change", ({ target }) => {
      this.workspace.setOnline(this.source.projectKey, target.checked);
      this.restart();
    });
    element("stop-preview").addEventListener("click", () => this.stop());
    element("restart-preview").addEventListener("click", () => this.restart());
    element("close-preview").addEventListener("click", () => this.close());
    element("clear-output").addEventListener("click", () =>
      element("output").replaceChildren()
    );
  }

  get isShown() {
    return !element("preview").hidden;
  }

  async start(file, mode) {
    this.stop();
    this.mode = mode;
    this.source = new PreviewSource(this.workspace, file, (path, isAlone) =>
      this.report(isAlone ? "alone" : "missing", path)
    );
    const isOnline = this.workspace.isOnline(this.source.projectKey);
    element("internet").checked = isOnline;
    element("preview").hidden = false;
    element("preview").dataset.mode = mode;
    element("output").replaceChildren();
    this.reported.clear();
    this.server = new PreviewServer({
      isOnline,
      fileFor: pathname => this.source.fileFor(pathname),
    });
    this.userContextId = PreviewContainers.create();
    await PreviewContainers.erase(this.userContextId);
    PreviewGuard.add(this.userContextId, {
      origin: this.server.origin,
      isOnline,
      onBlocked: (address, isLeaving) =>
        this.report(isLeaving ? "leaving" : "blocked", address),
    });
    await this.openFrame(
      this.server.origin +
        (mode === "run" ? this.source.runPath : this.source.entryPath)
    );
    this.setRunning(true);
  }

  async openFrame(address) {
    const frame = createFrame(address, this.userContextId);
    this.frame = frame;
    const { promise, resolve } = Promise.withResolvers();
    frame.addEventListener("XULFrameLoaderCreated", resolve, { once: true });
    frame.addEventListener("PreviewOutput", ({ detail }) =>
      this.received(detail)
    );
    element("preview-page").replaceChildren(frame);
    await promise;
    frame.browsingContext.sandboxFlags = FRAME_RULES;
    this.loadAddress(address);
  }

  loadAddress(address) {
    this.frame.loadURI(Services.io.newURI(address), {
      triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({
        userContextId: this.userContextId,
      }),
    });
  }

  received({ level, text }) {
    if (typeof level !== "string" || typeof text !== "string") {
      return;
    }
    if (level === "dropped") {
      this.report("dropped", "");
      return;
    }
    if (level === "debug" && text === FINISHED_MARK) {
      this.setRunning(false);
      this.report("finished", "");
      return;
    }
    if (level === "missing" || level === "blocked") {
      const isOwn = text.startsWith(this.server?.origin ?? "\0");
      if (!isOwn) {
        this.report(this.server?.isOnline ? "failed" : "blocked", text);
      }
      return;
    }
    if (level === "dialog") {
      this.report("dialog", text);
      return;
    }
    this.addLine(level, text);
  }

  report(kind, detail) {
    const shortDetail = detail.slice(0, MAX_DETAIL_LENGTH);
    const key = `${kind} ${shortDetail}`;
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    document.l10n
      .formatValue(`editor-output-${kind}`, { detail: shortDetail })
      .then(text => this.addLine("note", text), console.error);
  }

  addLine(level, text) {
    const output = element("output");
    const line = document.createElement("li");
    line.className = level;
    line.textContent = text.replaceAll(this.server?.origin ?? "\0", "");
    output.append(line);
    if (output.children.length > MAX_OUTPUT_LINES) {
      output.firstChild.remove();
    }
    line.scrollIntoView({ block: "nearest" });
  }

  setRunning(isRunning) {
    element("stop-preview").disabled = !isRunning;
  }

  refreshSoon() {
    if (this.mode !== "page" || !this.frame) {
      return;
    }
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), REFRESH_DELAY_MS);
  }

  refresh() {
    if (!this.workspace.open.includes(this.source.file)) {
      this.close();
      return;
    }
    if (this.frame) {
      this.reported.clear();
      element("output").replaceChildren();
      const { documentURI } = this.frame.browsingContext.currentWindowGlobal;
      if (documentURI?.prePath === this.server.origin) {
        this.frame.reload();
      } else {
        this.loadAddress(this.server.origin + this.source.entryPath);
      }
    }
  }

  restart() {
    const { file } = this.source;
    if (this.workspace.open.includes(file)) {
      this.start(file, this.mode).catch(console.error);
    } else {
      this.close();
    }
  }

  stop() {
    clearTimeout(this.refreshTimer);
    this.frame?.remove();
    this.frame = null;
    this.server?.close();
    this.server = null;
    if (this.userContextId) {
      PreviewGuard.remove(this.userContextId);
      PreviewContainers.erase(this.userContextId);
      this.userContextId = 0;
    }
    this.setRunning(false);
  }

  close() {
    this.stop();
    element("preview").hidden = true;
  }
}
