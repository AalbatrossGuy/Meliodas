import assert from "node:assert/strict";
import { test } from "node:test";

const PAPERWORK = "moz-src:///browser/components/meliodaspaperwork/";
const { MIN_SCORE, assess } = await import(`${PAPERWORK}ReceiptRules.sys.mjs`);
const { readFields, showsCardNumber } = await import(
  `${PAPERWORK}ReceiptFields.sys.mjs`
);

function score(text, headings = "", fieldCount = 0) {
  return assess({ text, headings, fieldCount });
}

const ORDER = "Order number: LB-90211\nTotal: $42.50\nPaid with Visa";

test("an order confirmation reaches the offer score", () => {
  assert.ok(score(ORDER, "Thank you for your order") >= MIN_SCORE);
});

test("a German invoice reaches the offer score", () => {
  const text = "Rechnungsnummer: R-2026-18\nGesamtbetrag: 119,00 €\nbezahlt";
  assert.ok(score(text, "Rechnung") >= MIN_SCORE);
});

test("a product page with a basket button is not a receipt", () => {
  assert.ok(score(`${ORDER}\nAdd to cart`, "Brass lantern") < MIN_SCORE);
});

test("a checkout form is not a receipt", () => {
  assert.ok(score(ORDER, "Your order", 9) < MIN_SCORE);
});

test("text without money is never offered", () => {
  assert.equal(score("Order number: LB-90211", "Order confirmed"), 0);
});

test("fields are read from an English receipt", () => {
  const fields = readFields({
    text: `3 December 2026\nSubtotal: $40.00\n${ORDER}`,
    headings: "Thank you",
    shop: "Lantern Books",
  });
  assert.deepEqual(fields, {
    shop: "Lantern Books",
    kind: "receipt",
    number: "LB-90211",
    date: "2026-12-03",
    amount: "42.50",
    currency: "USD",
  });
});

test("fields are read from a German invoice", () => {
  const { kind, date, amount, currency } = readFields({
    text: "05.11.2026\nRechnungsnummer: R-18\nGesamtbetrag: 1.234,56 €",
    headings: "Rechnung",
    shop: "",
  });
  assert.deepEqual(
    [kind, date, amount, currency],
    ["invoice", "2026-11-05", "1234.56", "EUR"]
  );
});

test("impossible and future dates are left empty", () => {
  for (const text of ["31.02.2026", "1 January 2090"]) {
    assert.equal(readFields({ text, headings: "", shop: "" }).date, "");
  }
});

test("a full card number is noticed, an order number is not", () => {
  assert.ok(showsCardNumber("Card 4111 1111 1111 1111"));
  assert.ok(!showsCardNumber("Card ending 1111, order 1234567890123"));
});
