import assert from "node:assert/strict";
import { test } from "node:test";

const LEAK_GUARD = "moz-src:///browser/components/meliodasleakguard/";
const { isAllowedService } = await import(
  `${LEAK_GUARD}AllowedServices.sys.mjs`
);
const { kindOfValue } = await import(`${LEAK_GUARD}FieldValue.sys.mjs`);

function address(text) {
  const url = new URL(text);
  return { asciiHost: url.hostname, filePath: url.pathname };
}

function field(value, { type = "text", autocomplete = "", name = "" } = {}) {
  return {
    value,
    type,
    name,
    id: "",
    getAttribute: () => autocomplete,
  };
}

test("payment services get email and card but never a password", () => {
  const stripe = address("https://api.stripe.com/v1/tokens");
  assert.ok(isAllowedService(stripe, "email"));
  assert.ok(isAllowedService(stripe, "card"));
  assert.ok(!isAllowedService(stripe, "password"));
});

test("lookalike and telemetry hosts are not payment services", () => {
  for (const spoof of [
    "https://api.stripe.com.evil.example/",
    "https://q.stripe.com/",
    "https://evil.example/api.stripe.com/",
  ]) {
    assert.ok(!isAllowedService(address(spoof), "email"), spoof);
  }
});

test("sign-in services get the email only", () => {
  const auth0 = address("https://shop.auth0.com/oauth/token");
  assert.ok(isAllowedService(auth0, "email"));
  assert.ok(!isAllowedService(auth0, "card"));
});

test("typed values are recognised by what they are", () => {
  assert.equal(kindOfValue(field(" a@b.example ")), "email");
  assert.equal(kindOfValue(field("4111 1111 1111 1111")), "card");
  assert.equal(kindOfValue(field("+44 20 7946 0958", { type: "tel" })), "phone");
  assert.equal(kindOfValue(field("longenough", { type: "password" })), "password");
});

test("short and ordinary text is ignored", () => {
  assert.equal(kindOfValue(field("short", { type: "password" })), null);
  assert.equal(kindOfValue(field("kettle")), null);
  assert.equal(kindOfValue(field("4111 1111 1111 1112")), null);
  assert.equal(kindOfValue(field("12345678")), null);
});
