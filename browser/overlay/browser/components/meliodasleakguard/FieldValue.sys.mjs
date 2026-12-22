const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_CHARACTERS = /^\+?[\d\s().-]+$/;
const CARD_CHARACTERS = /^[\d\s-]+$/;
const PHONE_HINT = /phone|mobile|\btel/i;
const MIN_PASSWORD_LENGTH = 8;
const MIN_PHONE_DIGITS = 8;
const MAX_PHONE_DIGITS = 15;
const MIN_CARD_DIGITS = 13;
const MAX_CARD_DIGITS = 19;

export function autocompleteOf(field) {
  return field.getAttribute("autocomplete") ?? "";
}

function digitsOf(text) {
  return text.replace(/\D/g, "");
}

function passesLuhn(digits) {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const doubled = index % 2 ? digit * 2 : Number(digit);
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);
  return sum % 10 === 0;
}

function isPhoneField(field) {
  const { name, id, type } = field;
  const autocomplete = autocompleteOf(field);
  if (/\bcc-/.test(autocomplete)) {
    return false;
  }
  return type === "tel" || PHONE_HINT.test(`${autocomplete} ${name} ${id}`);
}

function isCard(field, text) {
  const digits = digitsOf(text);
  return (
    CARD_CHARACTERS.test(text) &&
    digits.length >= MIN_CARD_DIGITS &&
    digits.length <= MAX_CARD_DIGITS &&
    !PHONE_HINT.test(autocompleteOf(field)) &&
    passesLuhn(digits)
  );
}

function isPhone(field, text) {
  const digits = digitsOf(text);
  return (
    isPhoneField(field) &&
    PHONE_CHARACTERS.test(text) &&
    digits.length >= MIN_PHONE_DIGITS &&
    digits.length <= MAX_PHONE_DIGITS
  );
}

export function isInput(element) {
  return element?.localName === "input" && typeof element.value === "string";
}

export function kindOfValue(field) {
  if (field.type === "password" || field.hasBeenTypePassword) {
    return field.value.length >= MIN_PASSWORD_LENGTH ? "password" : null;
  }
  const text = field.value.trim();
  if (EMAIL.test(text)) {
    return "email";
  }
  if (isCard(field, text)) {
    return "card";
  }
  return isPhone(field, text) ? "phone" : null;
}
