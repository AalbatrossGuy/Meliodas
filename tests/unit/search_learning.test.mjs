import assert from "node:assert/strict";
import { test } from "node:test";

const { proposals } = await import(
  "moz-src:///browser/components/meliodassearch/SearchLearner.sys.mjs"
);

function signals(site, kind, count, days) {
  return Array.from({ length: days }, (_unused, index) => ({
    site,
    kind,
    count,
    day: `2026-12-0${index + 1}`,
  }));
}

test("a site left quickly on several days is proposed for lowering", () => {
  const [proposal] = proposals(signals("thin.example", "exit", 3, 3));
  assert.equal(proposal.level, "lowered");
  assert.equal(proposal.reason, "exit");
});

test("one bad day is not enough", () => {
  assert.deepEqual(proposals(signals("thin.example", "exit", 30, 1)), []);
});

test("long visits outweigh a few quick exits", () => {
  const mixed = [
    ...signals("mixed.example", "exit", 3, 3),
    ...signals("mixed.example", "stay", 3, 3),
  ];
  assert.deepEqual(proposals(mixed), []);
});

test("a site sought out far down and read is proposed for raising", () => {
  const sought = [
    ...signals("good.example", "reach", 3, 3),
    ...signals("good.example", "stay", 1, 3),
  ];
  const [proposal] = proposals(sought);
  assert.equal(proposal.level, "raised");
});
