import test from "node:test";
import assert from "node:assert/strict";
import {
  canTransitionOrderStatus,
  shouldRestoreStockOnTransition,
} from "../src/server/modules/orders/order-status.logic.ts";

test("allows valid sequential order transitions", () => {
  assert.equal(canTransitionOrderStatus("pending", "confirmed"), true);
  assert.equal(canTransitionOrderStatus("confirmed", "processing"), true);
  assert.equal(canTransitionOrderStatus("processing", "shipped"), true);
  assert.equal(canTransitionOrderStatus("shipped", "delivered"), true);
  assert.equal(canTransitionOrderStatus("pending", "cancelled"), true);
  assert.equal(canTransitionOrderStatus("confirmed", "cancelled"), true);
});

test("blocks invalid status jumps and transitions out of terminal states", () => {
  assert.equal(canTransitionOrderStatus("pending", "delivered"), false);
  assert.equal(canTransitionOrderStatus("shipped", "cancelled"), false);
  assert.equal(canTransitionOrderStatus("delivered", "cancelled"), false);
  assert.equal(canTransitionOrderStatus("cancelled", "confirmed"), false);
});

test("flags stock restoration only on first transition to cancelled", () => {
  assert.equal(shouldRestoreStockOnTransition("confirmed", "cancelled"), true);
  assert.equal(shouldRestoreStockOnTransition("cancelled", "cancelled"), false);
  assert.equal(shouldRestoreStockOnTransition("pending", "confirmed"), false);
});
