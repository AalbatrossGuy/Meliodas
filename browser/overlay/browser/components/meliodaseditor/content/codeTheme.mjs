import {
  EditorView,
  HighlightStyle,
  syntaxHighlighting,
  tags,
} from "chrome://browser/content/meliodaseditor/engine/index.mjs";

export const highlighting = syntaxHighlighting(
  HighlightStyle.define([
    {
      tag: [tags.comment, tags.meta, tags.documentMeta],
      color: "var(--editor-code-comment)",
      fontStyle: "italic",
    },
    {
      tag: [tags.keyword, tags.operatorKeyword, tags.modifier],
      color: "var(--editor-code-keyword)",
    },
    {
      tag: [tags.string, tags.special(tags.string), tags.attributeValue],
      color: "var(--editor-code-string)",
    },
    {
      tag: [
        tags.number,
        tags.bool,
        tags.null,
        tags.atom,
        tags.regexp,
        tags.unit,
        tags.color,
      ],
      color: "var(--editor-code-value)",
    },
    {
      tag: [
        tags.function(tags.variableName),
        tags.function(tags.propertyName),
        tags.className,
        tags.typeName,
        tags.labelName,
      ],
      color: "var(--editor-code-name)",
    },
    {
      tag: [tags.tagName, tags.propertyName, tags.attributeName],
      color: "var(--editor-code-property)",
    },
    { tag: tags.heading, fontWeight: "bold" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strong, fontWeight: "bold" },
    { tag: tags.link, textDecoration: "underline" },
    { tag: tags.invalid, color: "var(--editor-code-invalid)" },
  ])
);

export function stylesheetHighlighting(support) {
  return syntaxHighlighting(
    HighlightStyle.define(
      [
        {
          tag: [tags.tagName, tags.operatorKeyword],
          color: "var(--editor-code-name)",
        },
        { tag: tags.variableName, color: "var(--editor-code-property)" },
      ],
      { scope: support.language }
    )
  );
}

const SELECTION = { backgroundColor: "var(--editor-selection)" };
const FIELD = {
  border: "1px solid var(--meliodas-line)",
  borderRadius: "8px",
  backgroundColor: "var(--meliodas-surface)",
  color: "var(--meliodas-text)",
};

const textStyles = {
  "&": {
    height: "100%",
    fontSize: "var(--code-size)",
    color: "var(--meliodas-text)",
    backgroundColor: "transparent",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "ui-monospace, Menlo, monospace",
    lineHeight: "1.6",
  },
  ".cm-content": {
    paddingBlock: "18px",
    caretColor: "var(--meliodas-accent)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeft: "1.5px solid var(--meliodas-accent)",
  },
  ".cm-gutters": {
    paddingBlockStart: "0",
    backgroundColor: "var(--meliodas-surface)",
    color: "var(--meliodas-muted)",
    border: "none",
    paddingInlineStart: "4px",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    minWidth: "32px",
    paddingInline: "6px 6px",
  },
  ".cm-foldGutter": { opacity: "0" },
  ".cm-gutters:hover .cm-foldGutter": { opacity: "1" },
  ".cm-activeLine": { backgroundColor: "var(--editor-active-line)" },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--editor-active-line)",
    color: "var(--meliodas-text)",
  },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground":
    SELECTION,
  ".cm-selectionBackground": SELECTION,
  ".cm-content ::selection": SELECTION,
  ".cm-selectionMatch": { backgroundColor: "var(--meliodas-accent-soft)" },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "var(--editor-selection)",
  },
  "&.cm-focused .cm-nonmatchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--meliodas-danger)",
  },
  "&.cm-focused .cm-fat-cursor": {
    background: "var(--meliodas-accent)",
    color: "var(--meliodas-on-accent) !important",
  },
  "&:not(.cm-focused) .cm-fat-cursor": {
    outline: "1px solid var(--meliodas-accent)",
  },
  ".cm-foldPlaceholder": {
    backgroundColor: "var(--meliodas-sunken)",
    color: "var(--meliodas-muted)",
    border: "none",
    borderRadius: "5px",
    padding: "0 5px",
  },
};

const panelStyles = {
  ".cm-panels": {
    backgroundColor: "var(--meliodas-sunken)",
    color: "var(--meliodas-text)",
    font: "message-box",
    fontSize: "12px",
  },
  ".cm-panels-top": { borderBottom: "1px solid var(--meliodas-line)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--meliodas-line)" },
  ".cm-panel.cm-search": { padding: "8px 36px 8px 8px" },
  ".cm-textfield": { ...FIELD, padding: "4px 8px", fontSize: "12px" },
  ".cm-button": {
    backgroundImage: "none",
    backgroundColor: "var(--meliodas-hover)",
    color: "inherit",
    border: "none",
    borderRadius: "8px",
    padding: "4px 10px",
    fontSize: "12px",
  },
  ".cm-button:hover, .cm-button:active": {
    backgroundImage: "none",
    backgroundColor: "var(--meliodas-pressed)",
  },
  ".cm-panel.cm-search label input": { accentColor: "var(--meliodas-accent)" },
  ".cm-panel.cm-search [name=close]": {
    color: "inherit",
    fontSize: "18px",
    top: "6px",
    right: "8px",
    width: "24px",
    height: "24px",
  },
  ".cm-searchMatch": {
    backgroundColor: "var(--meliodas-warning-soft)",
    outline: "1px solid var(--meliodas-warning)",
  },
  ".cm-searchMatch-selected": SELECTION,
  ".cm-vim-panel input": { color: "var(--meliodas-text)" },
  ".cm-tooltip": {
    backgroundColor: "var(--meliodas-glass-solid)",
    color: "var(--meliodas-glass-text)",
    border: "1px solid var(--meliodas-glass-line)",
    borderRadius: "9px",
    boxShadow: "var(--meliodas-card-shadow)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "3px 8px" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--meliodas-accent)",
    color: "var(--meliodas-on-accent)",
  },
  ".cm-lintRange-error": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--meliodas-danger)",
  },
  ".cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--meliodas-warning)",
  },
  ".cm-lintPoint-error:after": {
    borderBottomColor: "var(--meliodas-danger)",
  },
  ".cm-lintPoint-warning:after": {
    borderBottomColor: "var(--meliodas-warning)",
  },
  ".cm-lint-marker-error, .cm-lint-marker-warning": {
    content: '""',
    width: "8px",
    height: "8px",
    margin: "0.45em 2px 0",
    borderRadius: "50%",
    backgroundColor: "var(--meliodas-danger)",
  },
  ".cm-lint-marker-warning": { backgroundColor: "var(--meliodas-warning)" },
  ".cm-diagnostic-error, .cm-diagnostic-warning": {
    borderLeft: "none",
    color: "var(--meliodas-danger)",
  },
  ".cm-diagnostic-warning": { color: "var(--meliodas-warning)" },
};

const compareStyles = {
  "&.cm-merge-a .cm-changedLine, .cm-deletedChunk": {
    backgroundColor: "var(--editor-removed-line)",
  },
  "&.cm-merge-b .cm-changedLine": {
    backgroundColor: "var(--meliodas-accent-soft)",
  },
  "&.cm-merge-a .cm-changedText, &.cm-merge-b .cm-changedText, .cm-changedText":
    { background: "var(--editor-selection)" },
  "&.cm-merge-a .cm-changedLineGutter": {
    backgroundColor: "var(--meliodas-danger)",
  },
  "&.cm-merge-b .cm-changedLineGutter": {
    backgroundColor: "var(--meliodas-accent)",
  },
  ".cm-collapsedLines": {
    background: "var(--meliodas-sunken)",
    color: "var(--meliodas-muted)",
    font: "message-box",
    fontSize: "12px",
  },
};

export const theme = EditorView.theme({
  ...textStyles,
  ...panelStyles,
  ...compareStyles,
});
