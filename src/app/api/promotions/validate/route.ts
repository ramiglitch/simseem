import { z } from "zod";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { calculateDiscountAmount, isPromotionEligible, type PromotionRule } from "@/server/modules/pricing/pricing.logic";

const validatePromoSchema = z
  .object({
    code: z.string().trim().min(2, "Entrez un code promotionnel.").max(40),
    subtotal: z.number().int().min(0).max(1_000_000_000),
  })
  .strict();

export async function POST(request: Request) {
  let input;
  try {
    input = await parseJson(request, validatePromoSchema);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Code promo invalide.", 400);
  }

  try {
    const supabase = createServiceClient();
    const code = input.code.toUpperCase();

    const { data: promo, error } = await supabase
      .from("promotions")
      .select("id, name, code, discount_type, discount_value, min_order_amount, max_uses, current_uses, starts_at, ends_at, is_active")
      .eq("code", code)
      .maybeSingle();

    if (error) {
      if (error.message?.includes("Could not find the table")) {
        return jsonError("Les codes promotionnels ne sont pas encore activés.", 503);
      }
      console.error("Promotion lookup failed", error);
      return jsonError("Vérification du code promo impossible.", 503);
    }

    if (!promo) {
      return jsonError("Code promotionnel introuvable.", 404);
    }

    const rule: PromotionRule = {
      id: promo.id,
      name: promo.name,
      code: promo.code,
      discountType: promo.discount_type,
      discountValue: Number(promo.discount_value),
      minOrderAmount: Number(promo.min_order_amount || 0),
      maxUses: promo.max_uses === null ? null : Number(promo.max_uses),
      currentUses: Number(promo.current_uses || 0),
      startsAt: promo.starts_at,
      endsAt: promo.ends_at,
      isActive: Boolean(promo.is_active),
    };

    const eligibility = isPromotionEligible(rule, input.subtotal);
    if (!eligibility.eligible) {
      return jsonError(eligibility.reason || "Ce code promo n'est pas applicable.", 422);
    }

    const discountAmount = calculateDiscountAmount(rule, input.subtotal);
    return Response.json(
      {
        valid: true,
        code: rule.code,
        name: rule.name,
        discountType: rule.discountType,
        discountValue: rule.discountValue,
        discountAmount,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Promotion validation failed", error);
    return jsonError("Vérification du code promo temporairement indisponible.", 503);
  }
}
