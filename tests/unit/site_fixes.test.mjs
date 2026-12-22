import assert from "node:assert/strict";
import { test } from "node:test";

const FIXER = "moz-src:///browser/components/meliodasfixer/";
const { findCulprits } = await import(`${FIXER}CulpritSearch.sys.mjs`);
const { hawkChanges, isValidFix } = await import(`${FIXER}SiteFix.sys.mjs`);

const CANDIDATES = Array.from({ length: 16 }, (_unused, index) => index);

function breaksWhileOn(...needed) {
  return async off => needed.every(culprit => off.includes(culprit));
}

test("exactly the needed protections are found", async () => {
  for (const needed of [[0], [15], [3, 11]]) {
    const culprits = await findCulprits(
      () => CANDIDATES,
      breaksWhileOn(...needed)
    );
    assert.deepEqual(culprits.toSorted((a, b) => a - b), needed);
  }
});

test("nothing is blamed when turning everything off does not help", async () => {
  assert.equal(await findCulprits(() => CANDIDATES, async () => false), null);
});

test("a saved fix must name a whole web origin", () => {
  const fix = { origin: "https://shop.example", kind: "leak", value: "a.example" };
  assert.ok(isValidFix(fix));
  for (const origin of ["https://shop.example/path", "file:///tmp", "x"]) {
    assert.ok(!isValidFix({ ...fix, origin }), origin);
  }
  assert.ok(!isValidFix({ ...fix, kind: "everything" }));
  assert.ok(!isValidFix({ ...fix, value: "a b" }));
});

test("an allowed request is limited to the fixed site", () => {
  const { rules, filters, trusted } = hawkChanges([
    { origin: "https://shop.example", kind: "request", value: "*" },
  ]);
  assert.ok(rules.every(rule => rule.startsWith("shop.example ")));
  assert.deepEqual([filters, trusted], [[], []]);
});
