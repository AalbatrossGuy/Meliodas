const CODE_BLOCK = "pre, code";
const LANGUAGE_CLASS = /(?:^|\s)(?:lang(?:uage)?|highlight-source|highlight|brush:?)[-\s]([\w+#-]+)/i;
const MAX_ANCESTORS = 4;
const FALLBACK_CHARSET = "windows-1252";
const WEB_DOCUMENTS = ["text/html", "application/xhtml+xml"];
const MAX_TEXT_LENGTH = 5 * 1000 * 1000;

function plainText(value) {
  return String(value ?? "").slice(0, MAX_TEXT_LENGTH);
}

function codeBlockAt(target) {
  const code = target.closest?.(CODE_BLOCK);
  return code?.closest("pre") ?? code ?? null;
}

function languageOf(block) {
  const inner = block.querySelector("code");
  const candidates = [inner, block];
  let ancestor = block.parentElement;
  while (ancestor && candidates.length < MAX_ANCESTORS) {
    candidates.push(ancestor);
    ancestor = ancestor.parentElement;
  }
  for (const element of candidates.filter(Boolean)) {
    const named =
      element.dataset.lang ||
      element.dataset.language ||
      LANGUAGE_CLASS.exec(element.className)?.[1];
    if (named) {
      return named;
    }
  }
  return "";
}

function codeTextOf(block) {
  const codeElements = block.querySelectorAll("code");
  const code = codeElements.length === 1 ? codeElements[0] : block;
  return code.innerText ?? code.textContent;
}

function isRawFile(document) {
  return (
    !WEB_DOCUMENTS.includes(document.contentType) &&
    !document.contentType.startsWith("image/") &&
    !document.contentType.startsWith("video/") &&
    !document.contentType.startsWith("audio/") &&
    document.contentType !== "application/pdf"
  );
}

function rawText(document) {
  const { JSONView } = Cu.waiveXrays(document.defaultView);
  if (JSONView?.json) {
    return JSONView.json.textContent;
  }
  const isXml = !document.body;
  return isXml
    ? new document.defaultView.XMLSerializer().serializeToString(document)
    : document.body.textContent;
}

function bytesInFallbackCharset(text) {
  const allBytes = Uint8Array.from({ length: 256 }, (_, byte) => byte);
  const characters = new TextDecoder(FALLBACK_CHARSET).decode(allBytes);
  const byteOf = new Map(Array.from(characters, (char, byte) => [char, byte]));
  return Uint8Array.from(text, character => byteOf.get(character));
}

function withoutWrongCharset(text, { characterSet }) {
  if (characterSet !== FALLBACK_CHARSET) {
    return text;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      bytesInFallbackCharset(text)
    );
  } catch {
    return text;
  }
}

export class SendToEditorChild extends JSWindowActorChild {
  block = null;

  handleEvent({ composedTarget }) {
    this.block = codeBlockAt(composedTarget);
    this.sendAsyncMessage("SendToEditor:Offer", {
      hasBlock: Boolean(this.block) && !isRawFile(this.document),
      isRawFile: this.browsingContext.top === this.browsingContext &&
        isRawFile(this.document),
    });
  }

  receiveMessage({ data }) {
    switch (data) {
      case "selection":
        return {
          text: plainText(this.contentWindow.getSelection().toString()),
        };
      case "block":
        return {
          text: plainText(codeTextOf(this.block)),
          language: plainText(languageOf(this.block)),
        };
    }
    const text = plainText(rawText(this.document));
    return { text: withoutWrongCharset(text, this.document) };
  }
}
