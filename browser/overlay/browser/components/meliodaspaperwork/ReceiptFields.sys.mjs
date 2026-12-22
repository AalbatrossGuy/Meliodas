import {
  NUMBER_LINE,
  TOTAL_LINE,
} from "moz-src:///browser/components/meliodaspaperwork/ReceiptRules.sys.mjs";

const CURRENCIES = [
  [/₹|INR|Rs/i, "INR"],
  [/€|EUR/i, "EUR"],
  [/£|GBP/i, "GBP"],
  [/[¥￥]|JPY/i, "JPY"],
  [/CHF/i, "CHF"],
  [/AUD/i, "AUD"],
  [/CAD/i, "CAD"],
  [/\$|USD/i, "USD"],
];
const INVOICE_NAME =
  /invoice|rechnung|facture|factura|fattura|factuur|請求書|चालान|bill of supply/i;
const MONTHS = [
  "jan|janv|ene|gen|जनवरी",
  "feb|fév|फ़रवरी|फरवरी",
  "mar|mär|mrt|मार्च",
  "apr|avr|abr|अप्रैल",
  "may|mai|mei|mag|मई",
  "jun|juin|giu|जून",
  "jul|juil|lug|जुलाई",
  "aug|août|ago|अगस्त",
  "sep|set|सितंबर",
  "oct|okt|ott|अक्टूबर",
  "nov|नवंबर",
  "dec|dez|déc|dic|दिसंबर",
];
const MONTH = MONTHS.join("|");
const DATE_PATTERNS = [
  /(?<year>20\d\d)(?:-|\/|年)(?<month>\d{1,2})(?:-|\/|月)(?<day>\d{1,2})/,
  /(?<!\d)(?<day>\d{1,2})\.(?<month>\d{1,2})\.(?<year>20\d\d)/,
  new RegExp(
    `(?<!\\d)(?<day>\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:de\\s+)?(?<monthName>${MONTH})\\p{L}*\\p{M}*\\.?,?\\s+(?:de\\s+)?(?<year>20\\d\\d)`,
    "iu"
  ),
  new RegExp(
    `(?<monthName>${MONTH})\\p{L}*\\.?\\s+(?<day>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<year>20\\d\\d)`,
    "iu"
  ),
];
const CARD_NUMBER = /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g;
const MAX_FUTURE_DAYS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;

function monthNumber({ month, monthName }) {
  return month
    ? Number(month)
    : MONTHS.findIndex(names => new RegExp(`^(${names})`, "i").test(monthName)) +
        1;
}

function toDate(groups) {
  const month = monthNumber(groups);
  const day = Number(groups.day);
  const date = new Date(Date.UTC(Number(groups.year), month - 1, day));
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  const isPast = date.getTime() < Date.now() + MAX_FUTURE_DAYS * DAY_MS;
  return isReal && isPast ? date.toISOString().slice(0, 10) : "";
}

function findDate(text) {
  const matches = DATE_PATTERNS.map(pattern => pattern.exec(text))
    .filter(Boolean)
    .sort((first, second) => first.index - second.index);
  return matches.map(({ groups }) => toDate(groups)).find(Boolean) ?? "";
}

function toAmount(money) {
  const digits = money.replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  const decimals = /[.,](\d{1,2})$/.exec(digits);
  const whole = decimals ? digits.slice(0, decimals.index) : digits;
  return Number(`${whole.replace(/[.,]/g, "")}.${decimals?.[1] ?? "0"}`);
}

function findTotal(text) {
  const totals = [...text.matchAll(TOTAL_LINE)].map(({ groups }) => ({
    amount: toAmount(groups.money),
    currency:
      CURRENCIES.find(([pattern]) => pattern.test(groups.money))?.[1] ?? "",
  }));
  return totals.reduce(
    (largest, total) => (total.amount > largest.amount ? total : largest),
    { amount: 0, currency: "" }
  );
}

function passesLuhn(digits) {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const doubled = index % 2 ? digit * 2 : Number(digit);
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);
  return sum % 10 === 0;
}

export function showsCardNumber(text) {
  return (text.match(CARD_NUMBER) ?? [])
    .map(match => match.replace(/\D/g, ""))
    .some(digits => /^[3-6]/.test(digits) && passesLuhn(digits));
}

export function readFields({ text, headings, shop }) {
  const { amount, currency } = findTotal(text);
  const numberLine = NUMBER_LINE.exec(text);
  return {
    shop,
    kind: INVOICE_NAME.test(`${headings}\n${numberLine?.[0] ?? ""}`)
      ? "invoice"
      : "receipt",
    number: numberLine?.groups.code ?? "",
    date: findDate(text),
    amount: amount ? amount.toFixed(2) : "",
    currency,
  };
}
