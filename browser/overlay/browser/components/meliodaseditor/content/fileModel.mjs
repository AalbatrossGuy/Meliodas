import {
  isLargeText,
  languageForFile,
} from "chrome://browser/content/meliodaseditor/codeView.mjs";

const { MIXED_BREAKS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs"
);

const DEFAULT_BREAK = "\n";
const TAB_FILES = /^(gnu)?makefile$|\.mk$/i;

function usesTabs(name, text) {
  const tabLines = text.match(/^\t/gm)?.length ?? 0;
  const spaceLines = text.match(/^ {2}/gm)?.length ?? 0;
  return TAB_FILES.test(name) || tabLines > spaceLines;
}

export function newFileId() {
  return Services.uuid.generateUUID().toString().slice(1, -1);
}

export function createFile(
  codeView,
  {
    id = newFileId(),
    path = "",
    name = "",
    text = "",
    savedText = path ? null : "",
    language = languageForFile(name),
    lineBreak = DEFAULT_BREAK,
    hasByteOrderMark = false,
    digest = null,
    isChanged = false,
    isOutdated = false,
    source = "",
    gitea = null,
  }
) {
  const isLarge = isLargeText(text.length);
  const state = codeView.createState({
    text,
    isLarge,
    keepsBreaks: lineBreak === MIXED_BREAKS,
  });
  return {
    id,
    path,
    name,
    language,
    lineBreak,
    hasByteOrderMark,
    digest,
    isChanged,
    isOutdated,
    source,
    gitea,
    isLarge,
    usesTabs: usesTabs(name, text),
    state,
    savedDoc: savedText === null ? null : state.toText(savedText),
    isStored: true,
  };
}

export function textFrom(doc, lineBreak) {
  return doc.sliceString(
    0,
    undefined,
    lineBreak === MIXED_BREAKS ? DEFAULT_BREAK : lineBreak
  );
}

export function draftFrom(file, text) {
  const { id, path, name, language, lineBreak } = file;
  const { hasByteOrderMark, digest, isChanged, source, gitea } = file;
  return {
    id,
    path,
    name,
    language,
    lineBreak,
    hasByteOrderMark,
    digest,
    isChanged,
    source,
    gitea,
    text: path && !isChanged ? "" : text,
    closedAt: file.closedAt ?? 0,
    updatedAt: Date.now(),
  };
}
