import { revalidatePath } from "next/cache";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { createPromotionSchema, updatePriceSchema, updatePromotionSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";
import { z } from "zod";

const pricingActionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("price"), payload: updatePriceSchema }).strict(),
  z.object({ mode: z.literal("promotion"), payload: createPromotionSchema }).strict(),
]);

export async function GET(request: Request) {
  try {
    await requireAdminPermission("pricing:read", request);
    const supabase = createServiceClient();
    const [promosRes, historyRes] = await Promise.all([
      supabase.from("promotions").select("*").order("created_at", { ascending: false }).limit(50),
      supabase
        .from("price_history")
        .select("id, product_id, old_price, new_price, reason, created_at, products(title)")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    if (promosRes.error || historyRes.error) {
      console.error("Admin pricing query failed", promosRes.error || historyRes.error);
      return jsonError("Impossible de charger la tarification.", 503);
    }

    return Response.json(
      {
        promotions: promosRes.data ?? [],
        priceHistory: historyRes.data ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger la tarification.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("pricing:update", request);
    const input = await parseJson(request, pricingActionSchema);
    const supabase = createServiceClient();

    if (input.mode === "price") {
      const { productId, newPrice, reason } = input.payload;
      const { data: before, error: readErr } = await supabase
        .from("products")
        .select("id, title, price")
        .eq("id", productId)
        .maybeSingle();
      if (readErr || !before) return jsonError("Livre introuvable.", 404);

      const { error: updateErr } = await supabase
        .from("products")
        .update({ price: newPrice })
        .eq("id", productId);
      if (updateErr) return jsonError(updateErr.message, 400);

      await supabase.from("price_history").insert({
        product_id: productId,
        old_price: before.price,
        new_price: newPrice,
        changed_by: actor.userId,
        reason,
      });

      await writeAuditLog({
        actor,
        action: "pricing.updated",
        entityType: "product",
        entityId: productId,
        before: { price: before.price },
        after: { price: newPrice, reason },
        request,
      });

      revalidatePath("/catalogue");
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    }

    const { data: promo, error } = await supabase
      .from("promotions")
      .insert(input.payload)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "promotion.created",
      entityType: "promotion",
      entityId: promo.id,
      after: promo,
      request,
    });

    return Response.json({ promotion: promo }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Opération tarifaire invalide.", 400);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAdminPermission("pricing:update", request);
    const input = await parseJson(request, updatePromotionSchema);
    const supabase = createServiceClient();

    const { id, ...fields } = input;
    if (Object.keys(fields).length === 0) {
      return jsonError("Aucune modification fournie.", 400);
    }

    const { data: before, error: readErr } = await supabase
      .from("promotions")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readErr || !before) return jsonError("Promotion introuvable.", 404);

    const { data: updated, error } = await supabase
      .from("promotions")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "promotion.updated",
      entityType: "promotion",
      entityId: id,
      before,
      after: updated,
      request,
    });

    return Response.json({ promotion: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Mise à jour impossible.", 400);
  }
}
