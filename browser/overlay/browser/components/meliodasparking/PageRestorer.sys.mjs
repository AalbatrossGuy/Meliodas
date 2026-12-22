const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const RETRY_DELAY_MS = 500;
const SCROLL_DELAY_MS = 100;
const MAX_ATTEMPTS = 20;
const USER_EVENTS = ["pointerdown", "keydown", "wheel"];
const XHTML = "http://www.w3.org/1999/xhtml";

const CREATE_PASTE = `
  const paste = new ClipboardEvent("paste", {
    bubbles: true,
    cancelable: true,
    dataType: "text/plain",
    data: text,
  });
  paste.clipboardData.setData("text/html", html);
  paste;
`;

const APPLIED = "applied";
const WAITING = "waiting";
const CONFLICT = "conflict";

function restorePanel(panel, { top, left }) {
  panel.scrollTo({ top, left, behavior: "instant" });
  return Math.abs(panel.scrollTop - top) < 2 ? APPLIED : WAITING;
}

function withoutSpaces(text) {
  return text.replace(/\s+/g, "");
}

function pasteInto(editor, html, text) {
  const { defaultView: view } = editor.ownerDocument;
  const pageRights = new Cu.Sandbox(view, { sandboxPrototype: view });
  Object.assign(pageRights, { html, text });
  const paste = Cu.evalInSandbox(CREATE_PASTE, pageRights);
  return !editor.dispatchEvent(paste);
}

function insertInto(editor, { html, text }) {
  const document = editor.ownerDocument;
  const draft = document.createElement("div");
  draft.setHTML(html);
  const { scrollX: left, scrollY: top } = document.defaultView;
  editor.focus({ preventScroll: true });
  if (!pasteInto(editor, draft.innerHTML, text)) {
    document.execCommand("insertHTML", false, draft.innerHTML);
  }
  lazy.setTimeout(
    () => document.defaultView?.scrollTo({ left, top, behavior: "instant" }),
    SCROLL_DELAY_MS
  );
}

function restoreEditor(editor, saved) {
  const currentText = withoutSpaces(editor.textContent);
  if (!currentText) {
    insertInto(editor, saved);
    return WAITING;
  }
  if (currentText !== withoutSpaces(saved.text)) {
    return CONFLICT;
  }
  editor.blur();
  return APPLIED;
}

function restoreMedia(media, { time }) {
  if (media.readyState < media.HAVE_METADATA) {
    return WAITING;
  }
  media.currentTime = time;
  return APPLIED;
}

function restoreField(field, { value }) {
  if (typeof value === "boolean") {
    field.checked = value;
  } else {
    field.value = value.value ?? value;
  }
  for (const type of ["input", "change"]) {
    field.dispatchEvent(
      new field.ownerDocument.defaultView.Event(type, { bubbles: true })
    );
  }
  return APPLIED;
}

function atPath(document, { path }) {
  return document.querySelector(path);
}

function fieldFor(document, { id, xpath }) {
  if (id) {
    return document.getElementById(id);
  }
  return document.evaluate(
    xpath,
    document,
    () => XHTML,
    document.defaultView.XPathResult.FIRST_ORDERED_NODE_TYPE,
    null
  ).singleNodeValue;
}

function steps(saved, find, apply, isTyped) {
  return saved.map(item => ({ item, find, apply, isTyped }));
}

export class PageRestorer {
  constructor(document, { panels, editors, media, fields }) {
    this.document = document;
    const lateFields = fields.filter(field => !fieldFor(document, field));
    this.pending = [
      ...steps(panels, atPath, restorePanel, false),
      ...steps(lateFields, fieldFor, restoreField, true),
      ...steps(editors, atPath, restoreEditor, true),
      ...steps(media, atPath, restoreMedia, false),
    ];
    this.hasConflict = false;
    this.finished = Promise.withResolvers();
  }

  run() {
    const finish = () => this.finish();
    for (const type of USER_EVENTS) {
      this.document.defaultView.addEventListener(type, finish, {
        capture: true,
        once: true,
        mozSystemGroup: true,
      });
    }
    this.applyPending(MAX_ATTEMPTS);
    return this.finished.promise;
  }

  finish() {
    const isMissingText = this.pending.some(({ isTyped }) => isTyped);
    this.pending = [];
    this.finished.resolve(!isMissingText && !this.hasConflict);
  }

  applyPending(attemptsLeft) {
    if (!this.document.defaultView) {
      this.finish();
      return;
    }
    this.pending = this.pending.filter(({ item, find, apply }) => {
      const element = find(this.document, item);
      const outcome = element ? apply(element, item) : WAITING;
      this.hasConflict ||= outcome === CONFLICT;
      return outcome === WAITING;
    });
    if (!this.pending.length || !attemptsLeft) {
      this.finish();
      return;
    }
    lazy.setTimeout(
      () => this.applyPending(attemptsLeft - 1),
      RETRY_DELAY_MS
    );
  }
}
