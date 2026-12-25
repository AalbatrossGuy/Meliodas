const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const TEXT_TYPES = ["text", "password", "email", "tel", "url", "search"];
const SHORTEST_LIMIT = 6;
const SETTLE_MS = 100;

function takesPaste(field) {
  const isBox =
    field?.localName === "textarea" ||
    (field?.localName === "input" && TEXT_TYPES.includes(field.type));
  if (!isBox || field.readOnly || field.disabled) {
    return false;
  }
  const isSplitCode = field.maxLength >= 0 && field.maxLength < SHORTEST_LIMIT;
  return (
    !isSplitCode &&
    !/one-time-code/i.test(field.getAttribute("autocomplete") ?? "")
  );
}

export class BlockedPaste {
  constructor(actor) {
    this.actor = actor;
  }

  pasted(event, field) {
    if (
      !takesPaste(field) ||
      !event.clipboardData.types.includes("text/plain")
    ) {
      return;
    }
    const before = field.value;
    lazy.setTimeout(() => {
      if (Cu.isDeadWrapper(event) || Cu.isDeadWrapper(field)) {
        return;
      }
      const wasBlocked = event.defaultPrevented && field.value === before;
      if (wasBlocked && field.isConnected) {
        this.actor.sendAsyncMessage("MeliodasForms:Blocked", {
          fieldId: this.actor.idOf(field),
        });
      }
    }, SETTLE_MS);
  }

  paste(field, text) {
    if (!takesPaste(field)) {
      return;
    }
    field.focus();
    field.ownerDocument.execCommand("insertText", false, text);
  }
}
