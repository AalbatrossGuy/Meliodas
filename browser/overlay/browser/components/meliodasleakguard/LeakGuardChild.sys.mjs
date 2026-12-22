import {
  isInput,
  kindOfValue,
} from "moz-src:///browser/components/meliodasleakguard/FieldValue.sys.mjs";
import { submittedForm } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

const OWN_FRAME_TARGETS = ["", "_self", "_top", "_parent"];

function siteOf(address) {
  const uri = URL.parse(address)?.URI;
  return uri && /^https?$/.test(uri.scheme)
    ? Services.eTLD.getSchemelessSite(uri)
    : "";
}

function targetOf(form) {
  const baseTarget = form.ownerDocument
    .querySelector("base[target]")
    ?.getAttribute("target");
  return (form.getAttribute("target") ?? baseTarget ?? "").toLowerCase();
}

function staysOnSite(form) {
  const { baseURI, documentURI } = form.ownerDocument;
  const action = URL.parse(form.getAttribute("action") ?? "", baseURI)?.href;
  const site = siteOf(action ?? "");
  return (
    Boolean(site) &&
    site === siteOf(documentURI) &&
    OWN_FRAME_TARGETS.includes(targetOf(form))
  );
}

export class LeakGuardChild extends JSWindowActorChild {
  fieldIds = new Map();
  formsWhenTyped = new WeakMap();
  nextFieldId = 0;

  handleEvent(event) {
    if (event.type === "input") {
      this.fieldChanged(event.composedTarget ?? event.target, event.isTrusted);
      return;
    }
    const form = submittedForm(event);
    const isByScript = event.type === "DOMFormBeforeSubmit";
    if (form !== undefined && (!isByScript || staysOnSite(form))) {
      this.submitted(form);
    }
  }

  fieldChanged(field, isTyped) {
    if (!isInput(field)) {
      return;
    }
    const kind = kindOfValue(field);
    if (!kind && !this.fieldIds.has(field)) {
      return;
    }
    if (!this.fieldIds.has(field)) {
      this.fieldIds.set(field, this.nextFieldId++);
    }
    if (isTyped) {
      this.formsWhenTyped.set(field, field.form);
    }
    this.sendAsyncMessage("LeakGuard:Typed", {
      fieldId: this.fieldIds.get(field),
      kind,
      value: kind ? field.value : "",
      isTyped,
    });
  }

  formOf(field) {
    return this.formsWhenTyped.has(field)
      ? this.formsWhenTyped.get(field)
      : field.form;
  }

  submitted(form) {
    const fieldIds = [...this.fieldIds]
      .filter(([field]) => this.formOf(field) === form)
      .map(([, fieldId]) => fieldId);
    if (fieldIds.length) {
      this.sendAsyncMessage("LeakGuard:Submitted", { fieldIds });
    }
  }
}
