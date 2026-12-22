import {
  canTidy,
  tidied,
} from "chrome://browser/content/meliodaseditor/tidyUp.mjs";
import { askChoice } from "chrome://browser/content/meliodaseditor/questions.mjs";

const { EditorPickers } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorPickers.sys.mjs"
);
const { EditorSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSettings.sys.mjs"
);

function pickerContext() {
  return window.browsingContext.topChromeWindow.browsingContext;
}

export class FileActions {
  constructor({ workspace, codeView, comparison, gitea, isPrivate, run }) {
    this.workspace = workspace;
    this.codeView = codeView;
    this.comparison = comparison;
    this.gitea = gitea;
    this.isPrivate = isPrivate;
    this.run = run;
  }

  async saveAs(file = this.workspace.active) {
    const [title, untitled] = await document.l10n.formatValues([
      "editor-picker-save",
      "editor-untitled-file",
    ]);
    const path = await EditorPickers.destination(
      pickerContext(),
      title,
      file.name || untitled
    );
    if (path) {
      file.gitea = null;
      await this.workspace.write(file, { path });
    }
  }

  async tidy() {
    this.comparison.close();
    const { active } = this.workspace;
    const text = this.workspace.docOf(active).toString();
    const result = await tidied(text, active.language, {
      tabSize: EditorSettings.all().tabSize,
      usesTabs: active.usesTabs,
    });
    if (result !== text && active === this.workspace.active) {
      this.codeView.replaceText(result);
    }
  }

  async save() {
    const file = this.workspace.active;
    const shouldTidy =
      EditorSettings.all().tidiesOnSave &&
      !file.isLarge &&
      canTidy(file.language);
    if (shouldTidy) {
      await this.tidy();
    }
    if (file.gitea) {
      await this.gitea.commit(file);
    } else if (file.path) {
      await this.workspace.write(file, { expectedDigest: file.digest });
    } else {
      await this.saveAs(file);
    }
  }

  async close(file) {
    const wouldLoseText =
      this.isPrivate &&
      (file.path
        ? file.isChanged
        : this.workspace.textOf(file).length > 0);
    if (wouldLoseText) {
      const choice = await askChoice("editor-ask-close-private", {}, [
        "cancel",
        "discard",
      ]);
      if (choice !== "discard") {
        return;
      }
    }
    await this.workspace.close(file);
  }

  async openFiles() {
    const title = await document.l10n.formatValue("editor-picker-open");
    for (const path of await EditorPickers.files(pickerContext(), title)) {
      await this.run(
        () => this.workspace.openPath(path),
        PathUtils.filename(path)
      );
    }
  }

  async chooseFolder() {
    const title = await document.l10n.formatValue("editor-picker-folder");
    const path = await EditorPickers.folder(pickerContext(), title);
    if (path) {
      this.workspace.addFolder(path);
    }
    return path;
  }
}
