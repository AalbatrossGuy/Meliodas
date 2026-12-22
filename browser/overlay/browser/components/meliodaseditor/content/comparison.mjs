const MERGE_MODULE =
  "chrome://browser/content/meliodaseditor/engine/merge.mjs";

const { TextFiles } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs"
);

const SAVED_VERSION = "saved";

const element = id => document.getElementById(id);

export class Comparison {
  constructor(workspace, codeView) {
    this.workspace = workspace;
    this.codeView = codeView;
    this.view = null;
    element("compare-with").addEventListener("change", ({ target }) =>
      this.show(target.value).catch(console.error)
    );
    element("close-comparison").addEventListener("click", () => this.close());
  }

  async open(chosenId = "") {
    const { active, open } = this.workspace;
    const others = open.filter(file => file !== active && !file.isLarge);
    const savedOption = new Option("", SAVED_VERSION);
    document.l10n.setAttributes(savedOption, "editor-saved-version");
    const untitled = await document.l10n.formatValue("editor-untitled");
    const options = [
      ...(active.path ? [savedOption] : []),
      ...others.map(({ id, name }) => new Option(name || untitled, id)),
    ];
    element("compare-with").replaceChildren(...options);
    element("comparison").hidden = false;
    element("nothing-to-compare").hidden = options.length > 0;
    element("compare-with").disabled = !options.length;
    if (options.length) {
      const choice = chosenId || options[0].value;
      element("compare-with").value = choice;
      await this.show(choice);
    }
  }

  async textFor(choice) {
    if (choice === SAVED_VERSION) {
      return (await TextFiles.read(this.workspace.active.path)).text;
    }
    const file = this.workspace.open.find(({ id }) => id === choice);
    return this.workspace.docOf(file).toString();
  }

  async show(choice) {
    const [{ MergeView, EditorView, EditorState }, otherText] =
      await Promise.all([import(MERGE_MODULE), this.textFor(choice)]);
    this.view?.destroy();
    const shared = this.codeView.comparisonExtensions();
    this.view = new MergeView({
      parent: element("comparison-view"),
      a: {
        doc: otherText,
        extensions: [shared, EditorState.readOnly.of(true)],
      },
      b: {
        doc: this.codeView.state.doc,
        extensions: [
          shared,
          EditorView.updateListener.of(update => {
            if (update.docChanged) {
              this.codeView.applyChanges(update.changes);
            }
          }),
        ],
      },
      revertControls: "a-to-b",
      collapseUnchanged: { margin: 3, minSize: 6 },
      gutter: true,
    });
  }

  close() {
    this.view?.destroy();
    this.view = null;
    element("comparison").hidden = true;
  }
}
