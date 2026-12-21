const { test } = require("node:test");
const assert = require("node:assert/strict");
const { groupRewardVisits } = require("../lib/restaurant-operations/clover-reward-visits.ts");

const start = Date.UTC(2026, 11, 21, 17);
const order = (orderId, minutes, eligibleSubtotalCents = 1500) => ({
  orderId, paidAtMs: start + minutes * 60000, eligibleSubtotalCents,
});

test("two separate $15 receipts during the same hour earn one visit credit", () => {
  const visits = groupRewardVisits([order("second", 8), order("first", 0), order("second", 8)]);
  assert.equal(visits.length, 1);
  assert.deepEqual(visits[0].qualifyingOrderIds, ["first", "second"]);
});

test("the next visit starts at 60 minutes even after intermediate purchases", () => {
  const visits = groupRewardVisits([order("first", 0), order("middle", 59), order("next", 60)]);
  assert.deepEqual(visits.map(visit => visit.creditOrderId), ["first", "next"]);
});

test("the receipt minimum is $15 and subminimum receipts do not start a visit", () => {
  const visits = groupRewardVisits([order("below", 0, 1499), order("exact", 59), order("above", 70, 6500)]);
  assert.deepEqual(visits.map(visit => visit.qualifyingOrderIds), [["exact", "above"]]);
});
