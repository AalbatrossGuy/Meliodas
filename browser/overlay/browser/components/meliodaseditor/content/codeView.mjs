import {
  Compartment,
  EditorState,
  EditorView,
  LanguageDescription,
  basicSetup,
  completeAnyWord,
  indentUnit,
  indentWithTab,
  jsonParseLinter,
  keymap,
  languages,
  lineNumbers,
  lintGutter,
  linter,
  minimalSetup,
  openSearchPanel,
  searchKeymap,
} from "chrome://browser/content/meliodaseditor/engine/index.mjs";
import {
  highlighting,
  stylesheetHighlighting,
  theme,
} from "chrome://browser/content/meliodaseditor/codeTheme.mjs";

const JSON_LANGUAGE = "JSON";
const STYLESHEET_LANGUAGE = "CSS";
const FULL_FEATURES_LENGTH = 5 * 1000 * 1000;
const VIM_MODULE = "chrome://browser/content/meliodaseditor/engine/vim.mjs";

export const languageNames = languages
  .map(({ name }) => name)
  .sort((first, second) => first.localeCompare(second));

export function languageForFile(name) {
  return LanguageDescription.matchFilename(languages, name)?.name ?? "";
}

const LANGUAGE_ALIASES = { js: "JavaScript", ts: "TypeScript", sh: "Shell" };

export function languageNamed(name) {
  const wanted = name.toLowerCase().replace(/\d+$/, "");
  if (wanted in LANGUAGE_ALIASES) {
    return LANGUAGE_ALIASES[wanted];
  }
  return (
    LanguageDescription.matchLanguageName(languages, wanted, false)?.name ??
    languageForFile(`file.${wanted}`)
  );
}

export function isLargeText(length) {
  return length > FULL_FEATURES_LENGTH;
}

export class CodeView {
  constructor(parent, { settings, onChange, onMove }) {
    this.settings = settings;
    this.onChange = onChange;
    this.onMove = onMove;
    this.language = new Compartment();
    this.languageColours = new Compartment();
    this.options = new Compartment();
    this.vimKeys = new Compartment();
    this.vim = null;
    this.languageRequest = 0;
    this.usesTabs = false;
    this.support = null;
    this.colourScheme = matchMedia("(prefers-color-scheme: dark)");
    this.colourScheme.addEventListener("change", () => this.applySettings());
    this.view = new EditorView({ parent });
  }

  optionExtensions() {
    const { tabSize, wrapsLines } = this.settings;
    return [
      EditorState.tabSize.of(tabSize),
      indentUnit.of(this.usesTabs ? "\t" : " ".repeat(tabSize)),
      EditorView.darkTheme.of(this.colourScheme.matches),
      wrapsLines ? EditorView.lineWrapping : [],
    ];
  }

  vimExtension() {
    return this.settings.usesVimKeys && this.vim ? this.vim() : [];
  }

  createState({ text, keepsBreaks, isLarge }) {
    const features = isLarge
      ? [minimalSetup, lineNumbers(), keymap.of(searchKeymap)]
      : [
          basicSetup,
          highlighting,
          EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
        ];
    return EditorState.create({
      doc: text,
      extensions: [
        this.vimKeys.of(this.vimExtension()),
        keepsBreaks ? EditorState.lineSeparator.of("\n") : [],
        this.languageColours.of([]),
        features,
        keymap.of([indentWithTab]),
        theme,
        this.language.of([]),
        this.options.of(this.optionExtensions()),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            this.onChange();
          }
          if (update.docChanged || update.selectionSet) {
            this.onMove();
          }
        }),
      ],
    });
  }

  show({ state, usesTabs }) {
    this.usesTabs = usesTabs;
    this.support = null;
    this.languageRequest += 1;
    this.view.setState(state);
    this.applySettings();
  }

  get state() {
    return this.view.state;
  }

  async setLanguage(name) {
    const request = ++this.languageRequest;
    const description = languages.find(language => language.name === name);
    const support = await description?.load();
    if (request === this.languageRequest) {
      this.support = support;
      this.view.dispatch({
        effects: [
          this.language.reconfigure([
            support ?? [],
            name === JSON_LANGUAGE
              ? [linter(jsonParseLinter()), lintGutter()]
              : [],
          ]),
          this.languageColours.reconfigure(
            name === STYLESHEET_LANGUAGE ? stylesheetHighlighting(support) : []
          ),
        ],
      });
    }
  }

  applySettings() {
    document.documentElement.style.setProperty(
      "--code-size",
      `${this.settings.fontSize}px`
    );
    this.view.dispatch({
      effects: [
        this.options.reconfigure(this.optionExtensions()),
        this.vimKeys.reconfigure(this.vimExtension()),
      ],
    });
  }

  async changeSettings(settings) {
    this.settings = settings;
    if (settings.usesVimKeys) {
      ({ vim: this.vim } = await import(VIM_MODULE));
    }
    this.applySettings();
  }

  comparisonExtensions() {
    return [
      minimalSetup,
      lineNumbers(),
      this.languageColours.of(
        this.languageColours.get(this.view.state) ?? []
      ),
      highlighting,
      theme,
      this.language.of(this.support ?? []),
      this.optionExtensions(),
    ];
  }

  applyChanges(changes) {
    this.view.dispatch({ changes });
  }

  replaceText(text) {
    const { doc, selection } = this.state;
    const insert = this.state.toText(text);
    this.view.dispatch({
      changes: { from: 0, to: doc.length, insert },
      selection: { anchor: Math.min(selection.main.head, insert.length) },
      scrollIntoView: true,
    });
  }

  selectedText() {
    const { from, to } = this.state.selection.main;
    return this.state.sliceDoc(from, to);
  }

  insertAtCursor(text) {
    this.view.dispatch(
      this.state.replaceSelection(this.state.toText(text)),
      { scrollIntoView: true }
    );
    this.focus();
  }

  position() {
    const { doc, selection } = this.state;
    const { head } = selection.main;
    const line = doc.lineAt(head);
    return { line: line.number, column: head - line.from + 1 };
  }

  openSearch() {
    openSearchPanel(this.view);
  }

  focus() {
    this.view.focus();
  }
}
