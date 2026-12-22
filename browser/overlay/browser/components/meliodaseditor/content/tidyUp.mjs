const TIDY_MODULE = "chrome://browser/content/meliodaseditor/engine/tidy.mjs";
const KINDS = {
  JavaScript: "js",
  JSON: "js",
  "JSON-LD": "js",
  HTML: "html",
  CSS: "css",
};

export function canTidy(language) {
  return language in KINDS;
}

export async function tidied(text, language, { tabSize, usesTabs }) {
  const tools = await import(TIDY_MODULE);
  return tools[KINDS[language]](text, {
    indent_size: tabSize,
    indent_with_tabs: usesTabs,
    end_with_newline: text.endsWith("\n"),
    preserve_newlines: true,
    max_preserve_newlines: 2,
  });
}
