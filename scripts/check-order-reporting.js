"use strict";

const assert = require("node:assert/strict");
const { getOrderType, summarizeBillsByOrderType } = require("../order-reporting.js");

const bills = [
  { orderMode: "delivery", total: 230, items: [{ quantity: 2 }] },
  { orderMode: "takeaway", total: 50, items: [{ quantity: 1 }] },
  { orderMode: "dine-in", total: 120, items: [{ quantity: 3 }] },
  { orderMode: "counter", total: 10, items: [{ quantity: 1 }] },
  { total: 25, items: [{ quantity: 1 }] },
];
const summary = summarizeBillsByOrderType(bills);

assert.equal(getOrderType(bills[0]), "delivery");
assert.equal(getOrderType(bills[1]), "takeaway");
assert.equal(getOrderType(bills[4]), "unrecorded");
assert.deepEqual(summary.delivery, { orders: 1, items: 2, sales: 230 });
assert.deepEqual(summary.takeaway, { orders: 1, items: 1, sales: 50 });
assert.deepEqual(summary["dine-in"], { orders: 1, items: 3, sales: 120 });
assert.deepEqual(summary.counter, { orders: 1, items: 1, sales: 10 });
assert.deepEqual(summary.unrecorded, { orders: 1, items: 1, sales: 25 });

console.log("Order reporting checks passed: delivery, takeaway, counter, and legacy bills remain distinct.");
