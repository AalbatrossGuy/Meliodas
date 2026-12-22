const CONFIRMATION_PHRASES = [
  "order (is )?(confirmed|received|complete|confirmation)",
  "(payment|purchase) (is )?(confirmed|received|successful|complete|confirmation)",
  "booking (is )?confirm(ed|ation)",
  "thank(s| you) for (your (order|purchase|payment)|using)",
  "your (receipt|invoice)",
  "(bestellbestätigung|vielen dank für (ihre|deine) (bestellung|zahlung))",
  "(confirmation de (votre )?commande|merci pour votre (commande|achat))",
  "(confirmación de(l)? (pedido|compra)|gracias por (tu|su) (compra|pedido))",
  "(conferma (d['’])?ordine|grazie per (il tuo ordine|l['’]acquisto))",
  "(bestelbevestiging|bedankt voor (je|uw) (bestelling|aankoop))",
  "(ご注文(いただき)?ありがとう|ご購入ありがとう|注文確認)",
  "(ऑर्डर के लिए धन्यवाद|भुगतान सफल)",
];
const DOCUMENT_NAMES = [
  "tax invoice",
  "invoice",
  "receipt",
  "bill of supply",
  "rechnung",
  "quittung",
  "facture",
  "reçu",
  "factura",
  "recibo",
  "fattura",
  "ricevuta",
  "factuur",
  "領収書",
  "請求書",
  "रसीद",
  "चालान",
];
const NUMBER_LABELS = [
  "(order|invoice|receipt|booking|transaction|reference|confirmation|bill)( (id|no|number|reference|code|ref))?",
  "(bestell|rechnungs|auftrags|kunden)?nummer",
  "(numéro|n°|nº) de (la )?(commande|facture|reçu)",
  "(número|n\\.?º|núm\\.?) de (pedido|factura|recibo)",
  "numero (d['’])?(ordine|fattura|ricevuta)",
  "(bestel|factuur|order)nummer",
  "(注文|領収|請求書)番号",
  "(ऑर्डर|इनवॉइस|बिल) (नंबर|संख्या)",
];
const TOTAL_LABELS = [
  "grand total",
  "order total",
  "total (paid|amount|due|charged)",
  "amount( (paid|due|charged))?",
  "balance due",
  "total",
  "(gesamt|rechnungs)(betrag|summe)",
  "gesamt",
  "(montant )?total( ttc)?",
  "(importe )?total",
  "totale",
  "totaal",
  "(ご請求)?(合計|総額)(金額)?",
  "कुल( राशि)?",
];
const PAYMENT_WORDS =
  /\b(paid|payment method|visa|mastercard|amex|rupay|paypal|upi|gstin|vat (no|number|reg)|ending in|zahlungsart|bezahlt|payé|pagado|pagato|betaald)\b|お支払い|भुगतान/i;
const SHOPPING_WORDS =
  /\b(add to (cart|basket|bag)|buy now|(proceed|continue) to (checkout|payment)|place (your )?order|free (trial|template)|sign up free|get started|in den warenkorb|ajouter au panier|añadir (al carrito|a la cesta)|aggiungi al carrello|in winkelwagen)\b|カートに入れる/i;
const CURRENCY = "[$€£¥￥₹]|\\b(?:USD|EUR|GBP|INR|JPY|CHF|AUD|CAD|Rs)\\b\\.?";
const AMOUNT = "\\d{1,3}(?:[.,' \u00a0]\\d{2,3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const MONEY = `(?:(?:${CURRENCY})\\s?(?:${AMOUNT})|(?:${AMOUNT})\\s?(?:${CURRENCY}))`;
const ORDER_CODE = "[A-Z]{0,5}[-/]?(?=[A-Z0-9/-]*\\d)[A-Z0-9][A-Z0-9/-]{2,30}";

function anyOf(phrases) {
  return `(?:${phrases.join("|")})`;
}

const CONFIRMATION = new RegExp(anyOf(CONFIRMATION_PHRASES), "i");
const DOCUMENT_NAME = new RegExp(
  `(?<!\\p{L})${anyOf(DOCUMENT_NAMES)}(?!\\p{L})`,
  "iu"
);
export const NUMBER_LINE = new RegExp(
  `(?<!\\p{L})${anyOf(NUMBER_LABELS)}\\s*[:#№.]*\\s*#?\\s*(?<code>${ORDER_CODE})(?![\\p{L}\\d])`,
  "iu"
);
export const TOTAL_LINE = new RegExp(
  `(?<!\\p{L}|-)${anyOf(TOTAL_LABELS)}\\s*[:.]?[^\\d\\p{L}\\n]{0,6}\\s{0,6}(?<money>${MONEY})`,
  "giu"
);
const ANY_MONEY = new RegExp(MONEY, "gi");

export const MIN_SCORE = 7;
const MAX_AMOUNTS = 60;
const MAX_WORDS = 1500;
const MAX_FIELDS = 4;
const TITLE_LINES = 12;

function isShortLine(line) {
  return line.trim().length > 0 && line.length <= 80;
}

function topLines(text) {
  return text.split("\n").filter(isShortLine).slice(0, TITLE_LINES).join("\n");
}

export function assess({ text, headings, fieldCount }) {
  const top = `${headings}\n${topLines(text)}`;
  const amounts = text.match(ANY_MONEY)?.length ?? 0;
  const hasNumber = NUMBER_LINE.test(text);
  const hasTotal = text.search(TOTAL_LINE) !== -1;
  if (!amounts || (!hasNumber && !hasTotal)) {
    return 0;
  }
  const points = [
    [CONFIRMATION.test(top), 3],
    [DOCUMENT_NAME.test(top), 2],
    [hasNumber, 3],
    [hasTotal, 2],
    [PAYMENT_WORDS.test(text), 1],
    [SHOPPING_WORDS.test(text), -4],
    [fieldCount > MAX_FIELDS, -3],
    [amounts > MAX_AMOUNTS, -3],
    [text.split(/\s+/).length > MAX_WORDS, -4],
  ];
  return points.reduce(
    (total, [applies, value]) => (applies ? total + value : total),
    0
  );
}
