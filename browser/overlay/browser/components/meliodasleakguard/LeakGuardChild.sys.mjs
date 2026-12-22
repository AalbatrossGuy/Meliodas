import {
  isInput,
  kindOfValue,
} from "moz-src:///browser/components/meliodasleakguard/FieldValue.sys.mjs";
import { submittedForm } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

export class LeakGuardChild extends JSWindowActorChild {
  fieldIds = new Map();
  nextFieldId = 0;

  handleEvent(event) {
    if (event.type === "input") {
      this.fieldChanged(event.composedTarget ?? event.target);
      return;
    }
    const form = submittedForm(event);
    if (form !== undefined) {
      this.submitted(form);
    }
  }

  fieldChanged(field) {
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
    this.sendAsyncMessage("LeakGuard:Typed", {
      fieldId: this.fieldIds.get(field),
      kind,
      value: kind ? field.value : "",
    });
  }

  submitted(form) {
    const fieldIds = [...this.fieldIds]
      .filter(([field]) => field.form === form)
      .map(([, fieldId]) => fieldId);
    if (fieldIds.length) {
      this.sendAsyncMessage("LeakGuard:Submitted", { fieldIds });
    }
  }
}
