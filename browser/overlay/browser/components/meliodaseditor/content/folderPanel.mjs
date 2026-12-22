import {
  askChoice,
  askName,
} from "chrome://browser/content/meliodaseditor/questions.mjs";

const { FolderAccess } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/FolderAccess.sys.mjs"
);

function commandButton(id, icon, run) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.icon = icon;
  document.l10n.setAttributes(button, id);
  button.addEventListener("click", event => {
    event.preventDefault();
    run();
  });
  return button;
}

export class FolderPanel {
  constructor(list, { workspace, onProblem }) {
    this.list = list;
    this.workspace = workspace;
    this.onProblem = onProblem;
    this.expanded = new Set();
  }

  async run(work) {
    try {
      await work();
    } catch (error) {
      this.onProblem(error);
    }
    await this.render();
  }

  async render() {
    const items = await Promise.all(
      this.workspace.folders.map(root =>
        this.folderItem(root, {
          path: root,
          name: PathUtils.filename(root),
          isFolder: true,
        })
      )
    );
    const focused = this.focusedPath();
    this.list.replaceChildren(...items);
    this.markActive();
    if (focused) {
      this.entryFor(focused)?.focus();
    }
  }

  focusedPath() {
    const { activeElement } = document;
    return this.list.contains(activeElement) ? activeElement.dataset.path : "";
  }

  entryFor(path) {
    return Array.from(this.list.querySelectorAll("[data-path]")).find(
      entry => entry.dataset.path === path
    );
  }

  markActive() {
    const activePath = this.workspace.active?.path;
    for (const entry of this.list.querySelectorAll("[data-path]")) {
      entry.toggleAttribute("aria-current", entry.dataset.path === activePath);
    }
  }

  async folderItem(root, { path, name }) {
    const item = document.createElement("li");
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.dataset.path = path;
    const label = document.createElement("span");
    label.className = "entry-name";
    label.textContent = name;
    summary.append(label, this.folderCommands(root, path, name));
    details.append(summary);
    details.open = this.expanded.has(path);
    if (details.open) {
      details.append(await this.contents(root, path));
    }
    details.addEventListener("toggle", () => {
      if (details.open === this.expanded.has(path)) {
        return;
      }
      if (details.open) {
        this.expanded.add(path);
      } else {
        this.expanded.delete(path);
      }
      this.render().catch(console.error);
    });
    item.append(details);
    return item;
  }

  async contents(root, path) {
    const list = document.createElement("ul");
    try {
      const entries = await FolderAccess.list(root, path);
      list.append(
        ...(await Promise.all(
          entries.map(entry =>
            entry.isFolder
              ? this.folderItem(root, entry)
              : this.fileItem(root, entry)
          )
        ))
      );
    } catch {
      const problem = document.createElement("li");
      document.l10n.setAttributes(problem, "editor-folder-unreadable");
      list.append(problem);
    }
    return list;
  }

  fileItem(root, { path, name }) {
    const item = document.createElement("li");
    item.className = "file-entry";
    const open = document.createElement("button");
    open.className = "entry-name";
    open.textContent = name;
    open.dataset.icon = "file";
    open.dataset.path = path;
    open.addEventListener("click", () =>
      this.run(async () => {
        FolderAccess.checkInside(root, path);
        await this.workspace.openPath(path);
      })
    );
    item.append(open, this.entryCommands(root, path, name));
    return item;
  }

  folderCommands(root, path, name) {
    const commands = document.createElement("span");
    commands.className = "commands";
    commands.append(
      commandButton("editor-new-file-here", "new-file", () =>
        this.create(root, path, "editor-name-file", "createFile")
      ),
      commandButton("editor-new-folder-here", "new-folder", () =>
        this.create(root, path, "editor-name-folder", "createFolder")
      )
    );
    if (path === root) {
      commands.append(
        commandButton("editor-remove-folder", "close", () =>
          this.run(() => this.workspace.removeFolder(root))
        )
      );
    } else {
      commands.append(...this.entryCommands(root, path, name).children);
    }
    return commands;
  }

  entryCommands(root, path, name) {
    const commands = document.createElement("span");
    commands.className = "commands";
    commands.append(
      commandButton("editor-rename", "rename", () => this.rename(root, path, name)),
      commandButton("editor-move-to-bin", "bin", () => this.bin(root, path, name))
    );
    return commands;
  }

  create(root, folder, questionId, command) {
    return this.run(async () => {
      const name = await askName(questionId);
      if (name === null) {
        return;
      }
      const path = await FolderAccess[command](root, folder, name);
      this.expanded.add(folder);
      if (command === "createFile") {
        await this.workspace.openPath(path);
      }
    });
  }

  rename(root, path, oldName) {
    return this.run(async () => {
      const name = await askName("editor-name-rename", oldName);
      if (name !== null) {
        const newPath = await FolderAccess.rename(root, path, name);
        this.workspace.moved(path, newPath);
      }
    });
  }

  bin(root, path, name) {
    return this.run(async () => {
      const choice = await askChoice("editor-ask-bin", { name }, [
        "cancel",
        "bin",
      ]);
      if (choice === "bin") {
        await FolderAccess.moveToBin(root, path);
        this.workspace.binned(path);
      }
    });
  }
}
