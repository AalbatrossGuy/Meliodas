const { isTooLargeToSync } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/DraftSync.sys.mjs"
);

const PREVIEWED_LANGUAGES = ["HTML", "Markdown"];

const element = id => document.getElementById(id);

function stateOfDraft(file, workspace) {
  if (file.gitea) {
    return file.isChanged ? "uncommitted" : "committed";
  }
  const isDeviceOnly =
    file.isRefused || isTooLargeToSync(workspace.textOf(file));
  return isDeviceOnly ? "unsynced" : "draft";
}

function savedState(file, workspace) {
  if (!file.isStored) {
    return workspace.isPrivate ? "private" : "saving";
  }
  if (workspace.isPrivate && (file.isChanged || !file.path)) {
    return "private";
  }
  if (!file.path) {
    return stateOfDraft(file, workspace);
  }
  return file.isChanged ? "changed" : "saved";
}

function needsSaving(file, workspace) {
  return file.path || file.gitea
    ? file.isChanged
    : workspace.docOf(file).length > 0;
}

function updateLanguageTools({ language, isLarge }) {
  const isScript = language === "JavaScript";
  element("show-preview").hidden = !PREVIEWED_LANGUAGES.includes(language);
  element("show-preview").disabled = isLarge;
  element("run-script").hidden = !isScript;
  element("run-script").disabled = isLarge;
  element("try-on-page").disabled =
    isLarge || !(isScript || language === "CSS");
  element("compare").disabled = isLarge;
}

function updateSource({ source }) {
  const site = URL.parse(source)?.host ?? "";
  element("source").hidden = !site;
  document.l10n.setAttributes(element("source"), "editor-source", {
    site,
    address: source,
  });
}

export function updateFileStatus(workspace) {
  const { active } = workspace;
  updateLanguageTools(active);
  updateSource(active);
  element("save").classList.toggle("primary", needsSaving(active, workspace));
  document.l10n.setAttributes(element("saved"), "editor-saved-state", {
    state: savedState(active, workspace),
  });
}
