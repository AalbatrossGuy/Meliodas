const { SnippetStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/SnippetStore.sys.mjs"
);

const PREVIEW_LENGTH = 200;
const element = id => document.getElementById(id);

function tagsFrom(text) {
  return [...new Set(text.split(",").map(tag => tag.trim()).filter(Boolean))];
}

function rowButton(l10nId, act) {
  const button = document.createElement("button");
  button.type = "button";
  document.l10n.setAttributes(button, l10nId);
  button.addEventListener("click", act);
  return button;
}

export class SnippetsPanel {
  constructor({ workspace, codeView, isPrivate, run, onSaved }) {
    this.workspace = workspace;
    this.codeView = codeView;
    this.isPrivate = isPrivate;
    this.run = run;
    this.onSaved = onSaved;
    this.editedId = "";
    element("snippet-search").addEventListener("input", () => this.render());
    element("snippet-save-selection").addEventListener("click", () =>
      this.edit({
        id: "",
        name: "",
        language: this.workspace.active.language,
        code: this.codeView.selectedText(),
        tags: [],
      })
    );
    element("snippet-form").addEventListener("submit", event => {
      event.preventDefault();
      this.run(() => this.save());
    });
    element("snippet-cancel").addEventListener("click", () => {
      element("snippet-form").hidden = true;
    });
  }

  async open() {
    await SnippetStore.init();
    element("snippet-form").hidden = true;
    element("snippet-save-selection").hidden =
      this.isPrivate || !this.codeView.selectedText();
    element("snippets-private").hidden = !this.isPrivate;
    this.render();
    element("snippets").showModal();
    element("snippet-search").select();
  }

  render() {
    const found = SnippetStore.search(element("snippet-search").value);
    element("snippet-list").replaceChildren(
      ...found.map(snippet => this.row(snippet))
    );
    element("no-snippets").hidden = found.length > 0;
  }

  row(snippet) {
    const row = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = snippet.name;
    const details = document.createElement("span");
    details.className = "quiet";
    details.textContent = [snippet.language, ...snippet.tags]
      .filter(Boolean)
      .join(" · ");
    const code = document.createElement("pre");
    code.textContent = snippet.code.slice(0, PREVIEW_LENGTH);
    const buttons = document.createElement("span");
    buttons.className = "choices";
    buttons.append(
      rowButton("editor-snippet-insert", () => this.insert(snippet))
    );
    if (!this.isPrivate) {
      buttons.append(
        rowButton("editor-snippet-edit", () => this.edit(snippet)),
        rowButton("editor-forget", () =>
          this.run(async () => {
            await SnippetStore.remove(snippet.id);
            this.onSaved();
            this.render();
          })
        )
      );
    }
    row.append(name, details, code, buttons);
    return row;
  }

  insert({ code }) {
    element("snippets").close();
    this.codeView.insertAtCursor(code);
  }

  edit({ id, name, language, code, tags }) {
    this.editedId = id;
    element("snippet-name").value = name;
    element("snippet-language").value = language;
    element("snippet-tags").value = tags.join(", ");
    element("snippet-code").value = code;
    element("snippet-form").hidden = false;
    element("snippet-name").focus();
  }

  async save() {
    await SnippetStore.save({
      id: this.editedId,
      name: element("snippet-name").value.trim(),
      language: element("snippet-language").value,
      code: element("snippet-code").value,
      tags: tagsFrom(element("snippet-tags").value),
    });
    element("snippet-form").hidden = true;
    this.onSaved();
    this.render();
  }
}
