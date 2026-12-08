import { createHash } from "node:crypto";
import { checkoutSchema } from "@/lib/validation";
import { validateCheckoutGeoSelection } from "@/lib/algeria-geo";
import { clientIp, jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { sendOrderNotification } from "@/lib/whatsapp";
import {
  calculateDiscountAmount,
  isPromotionEligible,
  type PromotionRule,
} from "@/server/modules/pricing/pricing.logic";

export async function POST(request: Request) {
  let input;
  try {
    input = await parseJson(request, checkoutSchema);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid checkout information.", 400);
  }

  const geoCheck = validateCheckoutGeoSelection({
    wilaya: input.customer.wilaya,
    commune: input.customer.commune,
    locality: input.customer.locality,
    postalCode: input.customer.postalCode || null,
    postalCodeSource: input.customer.postalCodeSource ?? null,
  });
  if (!geoCheck.valid) {
    return jsonError(geoCheck.error, 400);
  }

  const supabase = createServiceClient();

  // Check store availability setting if store_settings table is deployed
  const storeOpenRes = await supabase
    .from("store_settings")
    .select("value")
    .eq("key", "store_open")
    .maybeSingle();
  if (!storeOpenRes.error && storeOpenRes.data?.value === false) {
    return jsonError("La boutique est temporairement fermée aux nouvelles commandes.", 503);
  }

  const bucket = createHash("sha256").update(clientIp(request)).digest("hex");
  const { data: allowed, error: rateError } = await supabase.rpc("consume_checkout_rate_limit", { p_bucket: bucket });
  if (rateError) {
    console.error("Checkout rate limiter failed", rateError);
    return jsonError("Checkout is temporarily unavailable. Please try again shortly.", 503);
  }
  if (!allowed) {
    return jsonError("Too many checkout attempts. Please wait 15 minutes and try again.", 429);
  }

  const postalNote = geoCheck.postalCode
    ? `CP: ${geoCheck.postalCode} (${geoCheck.postalCodeSource === "customer_manual" ? "saisi par le client" : "vérifié"})`
    : null;
  const localityNote = geoCheck.localityRecord ? `Localité: ${geoCheck.localityRecord.name_fr}` : null;
  const mergedNotes = [postalNote, localityNote, input.customer.notes].filter(Boolean).join(" | ") || null;

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        customer: input.customer,
        deliveryMode: input.deliveryMode,
        couponCode: input.couponCode ?? null,
        items: [...input.items].sort((a, b) => a.productId.localeCompare(b.productId)),
      })
    )
    .digest("hex");

  const { data, error } = await supabase.rpc("create_checkout_order", {
    p_idempotency_key: input.idempotencyKey,
    p_request_hash: requestHash,
    p_full_name: input.customer.fullName,
    p_phone: input.customer.phone,
    p_wilaya: `${geoCheck.wilaya.code} - ${geoCheck.wilaya.name_fr}`,
    p_commune: input.customer.commune,
    p_delivery_address: input.customer.deliveryAddress,
    p_notes: mergedNotes,
    p_items: input.items,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("insufficient stock") || msg.includes("unavailable")) {
      return jsonError("One or more books are no longer available in the requested quantity.", 409);
    }
    if (msg.includes("idempotency key conflict")) {
      return jsonError("This checkout key was already used for a different order. Please retry checkout.", 409);
    }
    if (msg.includes("invalid") || msg.includes("duplicate")) {
      return jsonError("The submitted order is invalid.", 400);
    }
    console.error("Order creation failed", error);
    return jsonError("We could not save the order. Please try again.", 500);
  }

  const order = data as { id: string; orderNumber: string; status: string; total: number; duplicate: boolean };
  let finalTotal = order.total;

  if (!order.duplicate) {
    // Authoritative server-side shipping fee, promotion discount, and postal provenance update.
    // All values come strictly from database records, never client totals.
    const subtotal = Number(order.total || 0);
    let deliveryFee = 0;
    let discountAmount = 0;
    let appliedCoupon: string | null = null;
    let appliedPromoId: string | null = null;

    // 1. Lookup configured shipping rate for the wilaya (or parent wilaya)
    const candidateCodes = [geoCheck.wilaya.code, geoCheck.wilaya.parent_wilaya_code].filter(
      (c): c is string => Boolean(c)
    );
    const { data: rateRows, error: rateLookupErr } = await supabase
      .from("shipping_rates")
      .select("wilaya_code, domicile_fee, stop_desk_fee, is_active")
      .in("wilaya_code", candidateCodes)
      .eq("is_active", true);

    if (!rateLookupErr && rateRows && rateRows.length > 0) {
      const exactRate =
        rateRows.find((r) => r.wilaya_code === geoCheck.wilaya.code) ??
        rateRows.find((r) => r.wilaya_code === geoCheck.wilaya.parent_wilaya_code);
      if (exactRate) {
        deliveryFee =
          input.deliveryMode === "stop_desk"
            ? Number(exactRate.stop_desk_fee || 0)
            : Number(exactRate.domicile_fee || 0);
      }
    }

    // 2. Validate and apply coupon code server-side if provided
    if (input.couponCode) {
      const { data: promo, error: promoErr } = await supabase
        .from("promotions")
        .select("id, name, code, discount_type, discount_value, min_order_amount, max_uses, current_uses, starts_at, ends_at, is_active")
        .eq("code", input.couponCode)
        .maybeSingle();

      if (!promoErr && promo) {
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
        if (isPromotionEligible(rule, subtotal).eligible) {
          discountAmount = calculateDiscountAmount(rule, subtotal);
          appliedCoupon = rule.code;
          appliedPromoId = rule.id;
        }
      }
    }

    finalTotal = Math.max(0, subtotal - discountAmount) + deliveryFee;

    const extendedPatch: Record<string, unknown> = {
      delivery_fee: deliveryFee,
      total: finalTotal,
      delivery_mode: input.deliveryMode,
      discount_amount: discountAmount,
      coupon_code: appliedCoupon,
      wilaya_code: geoCheck.wilaya.code,
      locality_snapshot: geoCheck.localityRecord?.name_fr ?? null,
      postal_code: geoCheck.postalCode ?? null,
      postal_code_source: geoCheck.postalCodeSource ?? null,
    };

    const { error: patchErr } = await supabase.from("orders").update(extendedPatch).eq("id", order.id);
    if (patchErr && (patchErr.message?.includes("column") || patchErr.message?.includes("schema cache"))) {
      // Backwards-compatible fallback when migrations 202612080001/0002 are not yet pushed.
      await supabase
        .from("orders")
        .update({ delivery_fee: deliveryFee, total: finalTotal })
        .eq("id", order.id);
    }

    if (appliedPromoId) {
      await supabase.rpc("increment_promotion_uses", { p_promo_id: appliedPromoId });
    }

    const { data: notificationOrder, error: orderReadError } = await supabase
      .from("orders")
      .select(
        "order_number,subtotal,delivery_fee,total,customer_name,customer_phone,delivery_address,wilaya_snapshot,commune_snapshot,notes,order_items(product_title_snapshot,product_author_snapshot,quantity,unit_price)"
      )
      .eq("id", order.id)
      .single();

    try {
      if (orderReadError || !notificationOrder) {
        throw new Error("Could not load the saved order for notification.");
      }
      const row = notificationOrder as unknown as Parameters<typeof sendOrderNotification>[0];
      await sendOrderNotification(row);
      const { error: logError } = await supabase
        .from("order_notification_logs")
        .update({
          status: "sent",
          attempts: 1,
          sent_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", order.id);
      if (logError) {
        console.error("WhatsApp sent but notification log update failed", { orderId: order.id, error: logError });
      }
    } catch (notifyErr) {
      const safeMessage = notifyErr instanceof Error ? notifyErr.message.slice(0, 500) : "Unknown notification failure";
      console.error("Order WhatsApp notification failed", { orderId: order.id, error: safeMessage });
      const { error: logError } = await supabase
        .from("order_notification_logs")
        .update({
          status: "failed",
          attempts: 1,
          last_error: safeMessage,
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", order.id);
      if (logError) {
        console.error("Notification failure log update failed", { orderId: order.id, error: logError });
      }
    }
  }

  return Response.json(
    {
      orderNumber: order.orderNumber,
      status: order.status,
      total: finalTotal,
      currency: "DZD",
      message: `Votre commande ${order.orderNumber} est enregistrée. Notre équipe va la confirmer.`,
    },
    { status: order.duplicate ? 200 : 201, headers: { "Cache-Control": "no-store" } }
  );
}
