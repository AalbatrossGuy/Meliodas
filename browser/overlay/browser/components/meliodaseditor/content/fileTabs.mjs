import { clearMessages } from "chrome://browser/content/meliodaseditor/messages.mjs";

function fileTab(file, workspace, closeFile) {
  const tab = document.createElement("span");
  tab.className = "file-tab";
  const isActive = file === workspace.active;
  tab.classList.toggle("active", isActive);
  const open = document.createElement("button");
  open.setAttribute("role", "tab");
  open.setAttribute("aria-selected", isActive);
  open.title = file.path;
  open.classList.toggle(
    "changed",
    Boolean((file.path || file.gitea) && file.isChanged)
  );
  const label = document.createElement("span");
  label.className = "tab-name";
  if (file.name) {
    label.textContent = file.name;
  } else {
    document.l10n.setAttributes(label, "editor-untitled");
  }
  open.append(label);
  open.addEventListener("click", () => {
    if (file !== workspace.active) {
      clearMessages();
      workspace.activate(file);
    }
  });
  const close = document.createElement("button");
  close.className = "close-file";
  close.dataset.icon = "close";
  document.l10n.setAttributes(close, "editor-close-file");
  close.addEventListener("click", () => closeFile(file).catch(console.error));
  tab.append(open, close);
  return tab;
}

function signatureOf(workspace) {
  return JSON.stringify(
    workspace.open.map(file => [
      file.id,
      file.name,
      file.path,
      file.isChanged,
      file === workspace.active,
    ])
  );
}

let shownSignature = "";

export function renderFileTabs(container, workspace, closeFile) {
  const signature = signatureOf(workspace);
  if (signature === shownSignature) {
    return;
  }
  shownSignature = signature;
  container.replaceChildren(
    ...workspace.open.map(file => fileTab(file, workspace, closeFile))
  );
  container.querySelector(".active")?.scrollIntoView({ block: "nearest" });
}
