import { autocompleteOf } from "moz-src:///browser/components/meliodasleakguard/FieldValue.sys.mjs";

const NEVER_AUTOCOMPLETE =
  /(^|\s)(off|cc-\S+|one-time-code|current-password|new-password|street-address|address-\S+|postal-code|country\S*|email|url|tel\S*)(\s|$)/i;
const NEVER_HINT =
  /passw|passcode|pwd|secret|token|seed|mnemonic|phrase|card|cc-?num|cvc|cvv|iban|\botp|one.?time|verif|2fa|mfa|captcha|search|query|address|street|postcode|postal|zip.?code/i;
const NEVER_INPUT_HINT = /e-?mail|\burl\b|website|\bpin\b|\bcode\b/i;
const SEARCH_NAMES = ["q", "s"];
const SEARCH_ROLES = ["search", "searchbox", "combobox"];
const MAX_NAME_LENGTH = 200;
const HINT_ATTRIBUTES = ["name", "id", "aria-label", "placeholder"];

export function draftField(target) {
  const element =
    target?.nodeType === Node.TEXT_NODE ? target.parentElement : target;
  if (element?.localName === "textarea") {
    return element;
  }
  if (element?.localName === "input") {
    return element.type === "text" ? element : null;
  }
  if (!element?.isContentEditable) {
    return null;
  }
  let host = element;
  while (host.parentElement?.isContentEditable) {
    host = host.parentElement;
  }
  return host;
}

function isEditable(field) {
  return field.localName !== "input" && field.localName !== "textarea";
}

function looksSecret(field) {
  if (field.hasBeenTypePassword) {
    return true;
  }
  const style = field.documentGlobal.getComputedStyle(field);
  return Boolean(style.webkitTextSecurity) && style.webkitTextSecurity !== "none";
}

function isSwitchedOff(field) {
  const form = field.form ?? field.closest("form");
  return (
    NEVER_AUTOCOMPLETE.test(autocompleteOf(field)) ||
    form?.getAttribute("autocomplete")?.toLowerCase() === "off"
  );
}

function isSearch(field) {
  return (
    SEARCH_ROLES.includes(field.getAttribute("role")) ||
    Boolean(field.closest("search, [role=search]")) ||
    SEARCH_NAMES.includes(field.getAttribute("name")?.toLowerCase())
  );
}

function hasNeverHint(field) {
  const hints = HINT_ATTRIBUTES.map(name => field.getAttribute(name)).join(" ");
  return (
    NEVER_HINT.test(hints) ||
    (field.localName === "input" && NEVER_INPUT_HINT.test(hints))
  );
}

export function mayKeep(field) {
  return !(
    field.disabled ||
    field.readOnly ||
    looksSecret(field) ||
    isSwitchedOff(field) ||
    isSearch(field) ||
    hasNeverHint(field)
  );
}

export function textOf(field) {
  return isEditable(field) ? field.innerText : field.value;
}

export function roughLength(field) {
  return (isEditable(field) ? field.textContent : field.value).length;
}

export function isEmpty(field) {
  return !(isEditable(field) ? field.textContent : field.value).trim();
}

function fieldsLike(root, { tag, name, id }) {
  const selector = tag === "editable" ? "[contenteditable]" : tag;
  return [...root.querySelectorAll(selector)].filter(
    other => (other.getAttribute("name") ?? "") === name && other.id === id
  );
}

export function describedField(document, description) {
  return fieldsLike(document, description)[description.position] ?? null;
}

export function fieldDescription(field) {
  const tag = isEditable(field) ? "editable" : field.localName;
  const name = field.getAttribute("name") ?? "";
  const id = field.id ?? "";
  const alike = fieldsLike(field.getRootNode(), { tag, name, id });
  return {
    tag,
    name: name.slice(0, MAX_NAME_LENGTH),
    id: id.slice(0, MAX_NAME_LENGTH),
    position: Math.max(alike.indexOf(field), 0),
  };
}
