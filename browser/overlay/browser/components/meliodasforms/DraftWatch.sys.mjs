import {
  describedField,
  draftField,
  fieldDescription,
  isEmpty,
  mayKeep,
  roughLength,
  textOf,
} from "moz-src:///browser/components/meliodasforms/DraftField.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const SHORTEST_KEPT = 41;
const LONGEST_KEPT = 100000;
const SAVE_DELAY_MS = 500;

export class DraftWatch {
  waiting = new Set();
  kept = new Set();
  written = new Set();
  timer = null;

  constructor(actor) {
    this.actor = actor;
  }

  typed(event, target) {
    const field = draftField(target);
    if (!field) {
      return;
    }
    const isShort = roughLength(field) < SHORTEST_KEPT;
    const wasErased = isShort && event.inputType?.startsWith("delete");
    if (wasErased || !mayKeep(field)) {
      this.forget(field);
      return;
    }
    if (!this.written.size) {
      this.actor.sendAsyncMessage("MeliodasForms:Written");
    }
    this.written.add(field);
    if (isShort) {
      return;
    }
    this.waiting.add(field);
    lazy.clearTimeout(this.timer);
    this.timer = lazy.setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  forget(field) {
    this.waiting.delete(field);
    if (this.kept.delete(field)) {
      this.send("MeliodasForms:Erased", field);
    }
  }

  flush() {
    lazy.clearTimeout(this.timer);
    for (const field of this.waiting) {
      this.keep(field);
    }
    this.waiting.clear();
  }

  keep(field) {
    if (!mayKeep(field)) {
      this.forget(field);
      return;
    }
    const text = textOf(field).slice(0, LONGEST_KEPT);
    if (text.length < SHORTEST_KEPT) {
      return;
    }
    this.kept.add(field);
    this.send("MeliodasForms:Draft", field, { text });
  }

  unsent() {
    this.flush();
    const lengths = [...this.written]
      .filter(field => field.isConnected && mayKeep(field) && !isEmpty(field))
      .map(roughLength);
    return {
      long: lengths.some(length => length >= SHORTEST_KEPT),
      short: lengths.some(length => length < SHORTEST_KEPT),
    };
  }

  find(description) {
    this.offer(describedField(this.actor.document, description));
  }

  sent(form) {
    this.flush();
    for (const field of this.written) {
      if ((field.form ?? field.closest("form")) === form) {
        this.written.delete(field);
      }
    }
    for (const field of this.kept) {
      if ((field.form ?? field.closest("form")) === form) {
        this.send("MeliodasForms:Sent", field);
      }
    }
  }

  focused(target) {
    const win = this.actor.contentWindow;
    const method = Services.focus.getLastFocusMethod(win);
    const byUser =
      method & (Services.focus.FLAG_BYMOUSE | Services.focus.FLAG_BYKEY);
    if (byUser && !(method & Services.focus.FLAG_BYJS)) {
      this.offer(target);
    }
  }

  clicked(target) {
    this.offer(target);
  }

  offer(target) {
    const field = draftField(target);
    if (field && isEmpty(field) && mayKeep(field)) {
      this.send("MeliodasForms:Empty", field);
    }
  }

  contextOpened(target) {
    const field = draftField(target);
    if (field && isEmpty(field) && mayKeep(field)) {
      this.send("MeliodasForms:Context", field);
    } else {
      this.actor.sendAsyncMessage("MeliodasForms:Context", {});
    }
  }

  putBack(field, text) {
    if (!isEmpty(field) || !mayKeep(field)) {
      return;
    }
    field.focus();
    field.ownerDocument.execCommand("insertText", false, text);
  }

  send(name, field, details = {}) {
    this.actor.sendAsyncMessage(name, {
      fieldId: this.actor.idOf(field),
      field: fieldDescription(field),
      ...details,
    });
  }
}
