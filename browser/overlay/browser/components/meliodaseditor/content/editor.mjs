import {
  CodeView,
  languageNamed,
  languageNames,
} from "chrome://browser/content/meliodaseditor/codeView.mjs";
import {
  clearMessages,
  showMessage,
} from "chrome://browser/content/meliodaseditor/messages.mjs";
import { Comparison } from "chrome://browser/content/meliodaseditor/comparison.mjs";
import { DraftLists } from "chrome://browser/content/meliodaseditor/draftLists.mjs";
import { FileActions } from "chrome://browser/content/meliodaseditor/fileActions.mjs";
import { FolderPanel } from "chrome://browser/content/meliodaseditor/folderPanel.mjs";
import { GiteaPanel } from "chrome://browser/content/meliodaseditor/giteaPanel.mjs";
import { PageTrial } from "chrome://browser/content/meliodaseditor/pageTrial.mjs";
import { PreviewPanel } from "chrome://browser/content/meliodaseditor/previewPanel.mjs";
import { RegexTester } from "chrome://browser/content/meliodaseditor/regexTester.mjs";
import { SnippetsPanel } from "chrome://browser/content/meliodaseditor/snippetsPanel.mjs";
import { SyncedDrafts } from "chrome://browser/content/meliodaseditor/syncedDrafts.mjs";
import { Workspace } from "chrome://browser/content/meliodaseditor/workspace.mjs";
import { updateFileStatus } from "chrome://browser/content/meliodaseditor/editorStatus.mjs";
import { FolderVisibility } from "chrome://browser/content/meliodaseditor/folderVisibility.mjs";
import { startToolsMenu } from "chrome://browser/content/meliodaseditor/toolsMenu.mjs";
import { canTidy } from "chrome://browser/content/meliodaseditor/tidyUp.mjs";
import { renderFileTabs } from "chrome://browser/content/meliodaseditor/fileTabs.mjs";
import { startSettings } from "chrome://browser/content/meliodaseditor/settings.mjs";

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { EditorSync } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSync.sys.mjs"
);
const { EditorSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSettings.sys.mjs"
);
const { MeliodasEditor } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/MeliodasEditor.sys.mjs"
);
const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PrivateBrowsingUtils.sys.mjs"
);

const IS_MAC = AppConstants.platform === "macosx";
const element = id => document.getElementById(id);
const browserWindow = () => window.browsingContext.topChromeWindow;
const isPrivate = PrivateBrowsingUtils.isContentWindowPrivate(window);

let codeView = null;
let workspace = null;
let folderPanel = null;
let markedPath = "";
let folderVisibility = null;
let previewPanel = null;
let pageTrial = null;
let comparison = null;
let files = null;
let draftLists = null;
let gitea = null;
let snippets = null;
let regexTester = null;

function reportProblem(error, name = workspace.active?.name ?? "") {
  if (!error.reason) {
    console.error("Meliodas Editor", error);
  }
  showMessage(`editor-problem-${error.reason ?? "unknown"}`, {
    name,
    count: error.details?.unreadable ?? 0,
    line: error.details?.line ?? 0,
    message: error.details?.message ?? "",
    site: error.details?.site ?? "",
  });
}

function updatePosition() {
  document.l10n.setAttributes(
    element("position"),
    "editor-position",
    codeView.position()
  );
}

function warnIfOutdated(file) {
  if (!file.isOutdated) {
    return;
  }
  showMessage("editor-problem-changed-outside", { name: file.name, count: 0 }, [
    ["editor-choice-reload", () => run(() => workspace.reload(file))],
    [
      "editor-choice-overwrite",
      () => run(() => workspace.write(file), file.name),
    ],
  ]);
}

function update() {
  const { active } = workspace;
  if (!active) {
    return;
  }
  renderFileTabs(element("file-tabs"), workspace, file => files.close(file));
  element("language").value = active.language;
  element("language").disabled = active.isLarge;
  element("large").hidden = !active.isLarge;
  element("tidy").disabled = active.isLarge || !canTidy(active.language);
  updateFileStatus(workspace);
  if (active.path !== markedPath) {
    markedPath = active.path;
    folderPanel?.markActive();
  }
  element("show-closed").hidden = isPrivate;
  updatePosition();
}

async function run(work, name) {
  try {
    await work();
  } catch (error) {
    if (error.reason === "changed-outside") {
      workspace.active.isOutdated = true;
      warnIfOutdated(workspace.active);
      return;
    }
    reportProblem(error, name);
  }
}

async function openFolder() {
  const path = await files.chooseFolder();
  if (path) {
    folderPanel.expanded.add(path);
    folderVisibility.choose(true);
    await folderPanel.render();
  }
}

function updateSplitButton() {
  const button = element("toggle-split");
  const isSplit = MeliodasEditor.isSplit(browserWindow());
  document.documentElement.toggleAttribute("data-split", isSplit);
  button.dataset.icon = isSplit ? "own-tab" : "split";
  document.l10n.setAttributes(
    button.firstElementChild,
    isSplit ? "editor-to-tab" : "editor-to-split"
  );
}

function connectControls() {
  const actions = {
    "new-file": () => workspace.activate(workspace.add({})),
    "open-files": () => files.openFiles(),
    "open-folder": openFolder,
    "menu-open-files": () => files.openFiles(),
    "menu-open-folder": openFolder,
    "open-gitea": () => gitea.open(),
    save: () => files.save(),
    "save-as": async () => {
      await files.saveAs();
      await folderPanel.render();
    },
    search: () => codeView.openSearch(),
    tidy: () => files.tidy(),
    "show-snippets": () => snippets.open(),
    "test-regex": () => regexTester.open(),
    "show-preview": () => previewPanel.start(workspace.active, "page"),
    "run-script": () => previewPanel.start(workspace.active, "run"),
    "try-on-page": () => pageTrial.start(workspace.active),
    compare: () => comparison.open(),
    "show-closed": () => draftLists.show(),
    "toggle-split": () => {
      MeliodasEditor.toggleSplit(browserWindow());
      updateSplitButton();
    },
  };
  for (const [id, action] of Object.entries(actions)) {
    element(id).addEventListener("click", () => {
      clearMessages();
      run(action);
    });
  }
  for (const id of ["language", "snippet-language"]) {
    element(id).append(
      ...["", ...languageNames].map(name => new Option(name, name))
    );
    document.l10n.setAttributes(element(id).options[0], "editor-plain-text");
  }
  element("language").addEventListener("change", event =>
    workspace.chooseLanguage(event.target.value)
  );
}

function connectShortcuts() {
  const actions = { s: () => files.save(), o: () => files.openFiles() };
  document.addEventListener("keydown", event => {
    const isCommand =
      (IS_MAC ? event.metaKey : event.ctrlKey) &&
      !event.shiftKey &&
      !event.altKey;
    const action = isCommand && actions[event.key];
    if (action && !document.querySelector("dialog[open]")) {
      event.preventDefault();
      clearMessages();
      run(action);
    }
  });
}

function watchWindow() {
  window.addEventListener("focus", () => {
    updateSplitButton();
    run(async () => {
      await workspace.checkOutside();
      warnIfOutdated(workspace.active);
      previewPanel.refreshSoon();
      await folderPanel.render();
    });
  });
  window.addEventListener("resize", updateSplitButton);
  window.addEventListener("pagehide", () => {
    workspace.savePending();
    previewPanel.stop();
    pageTrial.end();
  });
  if (isPrivate) {
    window.addEventListener("beforeunload", event => {
      if (workspace.hasUnsaved) {
        event.preventDefault();
      }
    });
  }
}

async function receiveTexts() {
  for (const { language, ...text } of MeliodasEditor.takeTexts(window)) {
    await workspace.addText({
      ...text,
      ...(language && { language: languageNamed(language) }),
    });
  }
}

function requestSync() {
  if (!isPrivate) {
    EditorSync.request();
  }
}

function createDialogs() {
  gitea = new GiteaPanel({ workspace, comparison });
  files = new FileActions({
    workspace,
    codeView,
    comparison,
    gitea,
    isPrivate,
    run,
  });
  draftLists = new DraftLists(workspace, run);
  snippets = new SnippetsPanel({
    workspace,
    codeView,
    isPrivate,
    run,
    onSaved: requestSync,
  });
  regexTester = new RegexTester(codeView);
}

function connectSync() {
  if (isPrivate) {
    return;
  }
  MeliodasEditor.workspace = new SyncedDrafts(workspace, name =>
    showMessage("editor-both-versions", { name })
  );
  requestSync();
}

async function start() {
  if (!MeliodasEditor.claim(window)) {
    element("elsewhere").hidden = false;
    element("go-elsewhere").addEventListener("click", () =>
      MeliodasEditor.goToOpenPage()
    );
    return;
  }
  element("editor").hidden = false;
  codeView = new CodeView(element("code"), {
    settings: EditorSettings.all(),
    onChange: () => workspace.edited(),
    onMove: updatePosition,
  });
  workspace = new Workspace({
    codeView,
    isPrivate,
    onUpdate: update,
    onActivate: () => comparison.close(),
    onEdit: file => {
      previewPanel.refreshSoon();
      pageTrial.edited(file);
    },
    onSaved: requestSync,
    onProblem: reportProblem,
  });
  folderPanel = new FolderPanel(element("folder-list"), {
    workspace,
    onProblem: reportProblem,
  });
  previewPanel = new PreviewPanel(workspace);
  pageTrial = new PageTrial(workspace, { isPrivate, onProblem: reportProblem });
  comparison = new Comparison(workspace, codeView);
  createDialogs();
  folderVisibility = new FolderVisibility();
  startToolsMenu(element("menu-button"), element("menu"));
  connectControls();
  connectShortcuts();
  startSettings(settings => codeView.changeSettings(settings));
  await workspace.restore();
  warnIfOutdated(workspace.active);
  folderVisibility.restore();
  await folderPanel.render();
  updateSplitButton();
  watchWindow();
  connectSync();
  window.addEventListener("EditorTextWaiting", () => run(receiveTexts));
  await run(receiveTexts);
}

start().catch(console.error);
