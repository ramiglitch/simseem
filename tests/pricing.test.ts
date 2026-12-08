import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateOrderTotals,
  isPromotionEligible,
  type PromotionRule,
} from "../src/server/modules/pricing/pricing.logic.ts";

const samplePromo: PromotionRule = {
  id: "promo-1",
  name: "Rentrée 20%",
  code: "RENTREE20",
  discountType: "percentage",
  discountValue: 20,
  minOrderAmount: 2000,
  maxUses: 100,
  currentUses: 10,
  startsAt: "2026-01-01T00:00:00.000Z",
  endsAt: "2026-12-31T23:59:59.000Z",
  isActive: true,
};

test("calculates percentage discount and delivery fee accurately", () => {
  const result = calculateOrderTotals({
    items: [
      { unitPrice: 1200, quantity: 2 },
      { unitPrice: 600, quantity: 1 },
    ],
    deliveryFee: 500,
    promotion: samplePromo,
    now: new Date("2026-06-15T12:00:00.000Z"),
  });

  assert.equal(result.subtotal, 3000);
  assert.equal(result.discountAmount, 600);
  assert.equal(result.total, 2900);
  assert.equal(result.appliedPromotionId, "promo-1");
});

test("rejects promotion when subtotal is below minOrderAmount", () => {
  const result = calculateOrderTotals({
    items: [{ unitPrice: 900, quantity: 1 }],
    deliveryFee: 500,
    promotion: samplePromo,
    now: new Date("2026-06-15T12:00:00.000Z"),
  });

  assert.equal(result.discountAmount, 0);
  assert.equal(result.appliedPromotionId, null);
  assert.match(result.rejectionReason ?? "", /minimum/i);
});

test("rejects expired or exhausted promotions", () => {
  const expired = isPromotionEligible(samplePromo, 5000, new Date("2027-01-01T00:00:00.000Z"));
  assert.equal(expired.eligible, false);

  const exhausted = isPromotionEligible({ ...samplePromo, currentUses: 100 }, 5000, new Date("2026-06-15T00:00:00.000Z"));
  assert.equal(exhausted.eligible, false);
});

test("fixed discount never produces a negative subtotal", () => {
  const fixedPromo: PromotionRule = {
    ...samplePromo,
    discountType: "fixed",
    discountValue: 5000,
    minOrderAmount: 0,
  };
  const result = calculateOrderTotals({
    items: [{ unitPrice: 1200, quantity: 1 }],
    deliveryFee: 400,
    promotion: fixedPromo,
    now: new Date("2026-06-15T12:00:00.000Z"),
  });

  assert.equal(result.discountAmount, 1200);
  assert.equal(result.total, 400);
});
