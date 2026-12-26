const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BlockedPaste:
    "moz-src:///browser/components/meliodasforms/BlockedPaste.sys.mjs",
  BlockedSubmit:
    "moz-src:///browser/components/meliodasforms/BlockedSubmit.sys.mjs",
  CutOffWatch:
    "moz-src:///browser/components/meliodasforms/CutOffWatch.sys.mjs",
  DraftWatch: "moz-src:///browser/components/meliodasforms/DraftWatch.sys.mjs",
  submittedForm:
    "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs",
});

function isOn(feature) {
  return Services.prefs.getBoolPref(`meliodas.forms.${feature}`, false);
}

export class MeliodasFormsChild extends JSWindowActorChild {
  fields = new Map();
  fieldIds = new WeakMap();
  watchers = new Map();

  watcher(name) {
    if (!this.watchers.has(name)) {
      this.watchers.set(name, new lazy[name](this));
    }
    return this.watchers.get(name);
  }

  idOf(field) {
    if (!this.fieldIds.has(field)) {
      const fieldId = this.fields.size;
      this.fieldIds.set(field, fieldId);
      this.fields.set(fieldId, field);
    }
    return this.fieldIds.get(field);
  }

  handleEvent(event) {
    const target = event.composedTarget ?? event.target;
    switch (event.type) {
      case "input":
        this.typed(event, target);
        break;
      case "focusin":
        this.focused(target);
        break;
      case "paste":
        this.pasted(event, target);
        break;
      case "contextmenu":
        this.contextOpened(target);
        break;
      case "MozInvalidForm":
        this.formRefused(event);
        break;
      case "pagehide":
        this.watchers.get("DraftWatch")?.flush();
        break;
      default:
        this.acted(event, target);
    }
  }

  typed(event, target) {
    if (isOn("draftNet") && event.isTrusted) {
      this.watcher("DraftWatch").typed(event, target);
    }
    if (isOn("cutOffWarning") && !event.isTrusted) {
      this.watcher("CutOffWatch").filled(target);
    }
  }

  focused(target) {
    if (isOn("draftNet")) {
      this.watcher("DraftWatch").focused(target);
    }
  }

  pasted(event, target) {
    if (!event.isTrusted) {
      return;
    }
    if (isOn("cutOffWarning")) {
      this.watcher("CutOffWatch").pasted(event, target);
    }
    if (isOn("pasteAnyway")) {
      this.watcher("BlockedPaste").pasted(event, target);
    }
  }

  contextOpened(target) {
    if (isOn("draftNet")) {
      this.watcher("DraftWatch").contextOpened(target);
    }
  }

  formRefused(event) {
    if (isOn("whyWontSend") && event.isTrusted) {
      this.watcher("BlockedSubmit").refused(event);
    }
  }

  acted(event, target) {
    if (event.type === "click" || event.key === "Enter") {
      this.watchers.get("DraftWatch")?.flush();
    }
    const form = lazy.submittedForm(event);
    if (form !== undefined) {
      this.watchers.get("DraftWatch")?.sent(form);
    }
    if (!event.isTrusted) {
      return;
    }
    this.watchers.get("CutOffWatch")?.userActed();
    if (event.type === "click") {
      this.watchers.get("DraftWatch")?.clicked(target);
    }
  }

  receiveMessage({ name, data }) {
    if (name === "MeliodasForms:Unsent") {
      const nothing = { long: false, short: false };
      return this.watchers.get("DraftWatch")?.unsent() ?? nothing;
    }
    if (name === "MeliodasForms:Find") {
      this.watcher("DraftWatch").find(data.field);
      return null;
    }
    const field = this.fields.get(data.fieldId);
    if (!field?.isConnected) {
      return null;
    }
    switch (name) {
      case "MeliodasForms:PutBack":
        this.watcher("DraftWatch").putBack(field, data.text);
        break;
      case "MeliodasForms:Paste":
        this.watcher("BlockedPaste").paste(field, data.text);
        break;
      case "MeliodasForms:ShowWhere":
        this.watcher("BlockedSubmit").show(field);
        break;
    }
    return null;
  }
}
