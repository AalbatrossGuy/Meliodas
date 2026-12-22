import { isInput } from "moz-src:///browser/components/meliodasleakguard/FieldValue.sys.mjs";

const BUTTONS =
  "button, input[type=submit], input[type=button], input[type=image], [role=button]";
const SUBMIT_BUTTONS =
  "button:not([type]), button[type=submit], input[type=submit], input[type=image]";

export const FORM_ACTION_EVENTS = {
  keydown: { capture: true, createActor: false },
  click: { capture: true, createActor: false },
  DOMFormBeforeSubmit: { createActor: false },
};

function clickedForm(target) {
  const button = target.closest?.(BUTTONS);
  if (!button) {
    return undefined;
  }
  const form = button.form ?? button.closest("form");
  const isSubmitButton = button.matches(SUBMIT_BUTTONS);
  return !form || isSubmitButton || !form.querySelector(SUBMIT_BUTTONS)
    ? form
    : undefined;
}

export function submittedForm(event) {
  if (event.type === "DOMFormBeforeSubmit") {
    return event.target;
  }
  if (!event.isTrusted) {
    return undefined;
  }
  const target = event.composedTarget ?? event.target;
  if (event.type === "click") {
    return clickedForm(target);
  }
  return event.key === "Enter" && isInput(target) ? target.form : undefined;
}
