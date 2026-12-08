export type DiscountType = "percentage" | "fixed";

export type PromotionRule = {
  id: string;
  name: string;
  code: string | null;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxUses: number | null;
  currentUses: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
};

export type PricingResult = {
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
  appliedPromotionId: string | null;
  rejectionReason: string | null;
};

export function isPromotionEligible(
  promo: PromotionRule,
  subtotal: number,
  now: Date = new Date()
): { eligible: boolean; reason: string | null } {
  if (!promo.isActive) return { eligible: false, reason: "La promotion est inactive." };
  if (promo.startsAt && now < new Date(promo.startsAt)) {
    return { eligible: false, reason: "La promotion n'a pas encore commencé." };
  }
  if (promo.endsAt && now > new Date(promo.endsAt)) {
    return { eligible: false, reason: "La promotion a expiré." };
  }
  if (promo.maxUses !== null && promo.currentUses >= promo.maxUses) {
    return { eligible: false, reason: "La limite d'utilisation de cette promotion est atteinte." };
  }
  if (subtotal < promo.minOrderAmount) {
    return {
      eligible: false,
      reason: `Montant minimum requis : ${promo.minOrderAmount} DA.`,
    };
  }
  return { eligible: true, reason: null };
}

export function calculateDiscountAmount(promo: PromotionRule, subtotal: number): number {
  if (subtotal <= 0) return 0;
  if (promo.discountType === "percentage") {
    const pct = Math.max(0, Math.min(90, promo.discountValue));
    return Math.min(subtotal, Math.round((subtotal * pct) / 100));
  }
  return Math.min(subtotal, Math.max(0, Math.round(promo.discountValue)));
}

export function calculateOrderTotals(params: {
  items: { unitPrice: number; quantity: number }[];
  deliveryFee: number;
  promotion?: PromotionRule | null;
  now?: Date;
}): PricingResult {
  const subtotal = params.items.reduce((sum, item) => {
    if (item.unitPrice < 0 || item.quantity < 1) {
      throw new Error("Invalid item price or quantity.");
    }
    return sum + Math.round(item.unitPrice) * item.quantity;
  }, 0);

  const deliveryFee = Math.max(0, Math.round(params.deliveryFee));
  if (!params.promotion) {
    return {
      subtotal,
      discountAmount: 0,
      deliveryFee,
      total: subtotal + deliveryFee,
      appliedPromotionId: null,
      rejectionReason: null,
    };
  }

  const check = isPromotionEligible(params.promotion, subtotal, params.now);
  if (!check.eligible) {
    return {
      subtotal,
      discountAmount: 0,
      deliveryFee,
      total: subtotal + deliveryFee,
      appliedPromotionId: null,
      rejectionReason: check.reason,
    };
  }

  const discountAmount = calculateDiscountAmount(params.promotion, subtotal);
  return {
    subtotal,
    discountAmount,
    deliveryFee,
    total: Math.max(0, subtotal - discountAmount) + deliveryFee,
    appliedPromotionId: params.promotion.id,
    rejectionReason: null,
  };
}
