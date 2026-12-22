import assert from "node:assert/strict";
import { test } from "node:test";

const { fromInputValue, nextMondayMorning, toInputValue, tomorrowMorning } =
  await import(
    "moz-src:///browser/components/meliodasparking/ReminderDates.sys.mjs"
  );

function local(...parts) {
  return new Date(...parts).getTime();
}

test("tomorrow means nine in the morning, across a year end", () => {
  const now = local(2026, 11, 31, 23, 50);
  assert.equal(tomorrowMorning(now), local(2027, 0, 1, 9));
});

test("next Monday is a week away when today is Monday", () => {
  const monday = local(2026, 11, 21, 8);
  assert.equal(nextMondayMorning(monday), local(2026, 11, 28, 9));
  assert.equal(nextMondayMorning(local(2026, 11, 27, 8)), local(2026, 11, 28, 9));
});

test("the date field keeps local time both ways", () => {
  const time = local(2027, 2, 5, 14, 30);
  assert.equal(toInputValue(time), "2027-03-05T14:30");
  assert.equal(fromInputValue(toInputValue(time)), time);
  assert.equal(toInputValue(0), "");
  assert.equal(fromInputValue(""), 0);
});
