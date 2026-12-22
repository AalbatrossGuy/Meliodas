import { autocompleteOf } from "moz-src:///browser/components/meliodasleakguard/FieldValue.sys.mjs";
import { submittedForm } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

const CODE_HINT =
  /one-time-code|\botp\b|one.?time|verif\w*.?code|pass.?code|totp|2fa|mfa/i;
const NAME_HINT = /user|email|e-mail|login|account|identifier/i;
const NAME_TYPES = ["email", "text", "tel"];
const MAX_NAME_LENGTH = 320;
const RECORDING_PREF = "meliodas.accounts.enabled";

function describe(field) {
  return `${autocompleteOf(field)} ${field.name} ${field.id}`;
}

function isPasswordField(field) {
  return field.type === "password" || field.hasBeenTypePassword;
}

function isCodeField(field) {
  return !isPasswordField(field) && CODE_HINT.test(describe(field));
}

function isNameField(field) {
  return (
    NAME_TYPES.includes(field.type) &&
    !isCodeField(field) &&
    (field.type === "email" || NAME_HINT.test(describe(field)))
  );
}

function isVisible(field) {
  return field.isConnected && field.checkVisibility({ visibilityProperty: true });
}

export class SignInChild extends JSWindowActorChild {
  typedFields = new Set();

  handleEvent(event) {
    if (event.type === "input") {
      const field = event.composedTarget ?? event.target;
      if (field?.localName === "input") {
        this.typedFields.add(field);
      }
      return;
    }
    const form = submittedForm(event);
    const isRecorded = Services.prefs.getBoolPref(RECORDING_PREF, false);
    if (isRecorded && form !== undefined) {
      this.submitted(form);
    }
  }

  receiveMessage({ name }) {
    return name === "SignIn:IsFormShown" ? this.isFormShown() : undefined;
  }

  inputs() {
    const inDocument = this.document.querySelectorAll("input");
    return [...new Set([...inDocument, ...this.typedFields])];
  }

  isFormShown() {
    return this.inputs().some(
      field =>
        isVisible(field) && (isPasswordField(field) || isCodeField(field))
    );
  }

  submitted(form) {
    const fields = this.inputs().filter(
      field => field.form === form && field.value
    );
    const typed = fields.filter(field => this.typedFields.has(field));
    const accountName =
      fields.find(isNameField)?.value.trim().slice(0, MAX_NAME_LENGTH) ?? "";
    if (typed.some(isPasswordField)) {
      this.report("password", accountName);
    } else if (typed.some(isCodeField)) {
      this.report("code", accountName);
    } else if (typed.some(isNameField)) {
      this.report(null, accountName);
    }
  }

  report(method, accountName) {
    this.sendAsyncMessage("SignIn:Submitted", { method, accountName });
  }
}
