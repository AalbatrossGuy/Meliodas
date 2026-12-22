const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const SHORTEST_LIMIT = 6;
const NEWLINES_PREF = "editor.singleLine.pasteNewlines";

function limitOf(field) {
  if (field?.localName !== "input" && field?.localName !== "textarea") {
    return 0;
  }
  const hint = `${field.getAttribute("autocomplete")} ${field.name} ${field.id}`;
  if (/one-time-code|\botp|one.?time/i.test(hint)) {
    return 0;
  }
  return field.maxLength >= SHORTEST_LIMIT ? field.maxLength : 0;
}

function asInserted(field, text) {
  const unixText = text.replace(/\r\n?/g, "\n");
  if (field.localName === "textarea") {
    return unixText;
  }
  switch (Services.prefs.getIntPref(NEWLINES_PREF, 1)) {
    case 1:
      return unixText.replace(/^\n+/, "").split("\n")[0];
    case 3:
      return unixText.replace(/\n/g, "");
    case 5:
      return unixText.trim().replace(/\s*\n\s*/g, "");
    default:
      return unixText.replace(/\n+$/, "").replace(/\n/g, " ");
  }
}

function selectedLength(field) {
  return (field.selectionEnd ?? 0) - (field.selectionStart ?? 0);
}

export class CutOffWatch {
  overfilled = null;

  constructor(actor) {
    this.actor = actor;
  }

  pasted(event, field) {
    const limit = limitOf(field);
    if (!limit || field.readOnly || field.disabled) {
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    const total = asInserted(field, text).length;
    const room = limit - (field.value.length - selectedLength(field));
    if (total <= room) {
      return;
    }
    lazy.setTimeout(() => {
      if (!event.defaultPrevented) {
        this.report(field, Math.max(room, 0), total);
      }
    }, 0);
  }

  filled(field) {
    const limit = limitOf(field);
    if (limit && field.value.length > limit) {
      this.overfilled = field;
    }
  }

  userActed() {
    const field = this.overfilled;
    const limit = field && limitOf(field);
    if (!limit || field.value.length <= limit) {
      return;
    }
    this.overfilled = null;
    this.report(field, limit, field.value.length);
  }

  report(field, kept, total) {
    this.actor.sendAsyncMessage("MeliodasForms:CutOff", {
      kept,
      total,
      isPassword: field.hasBeenTypePassword,
    });
  }
}
