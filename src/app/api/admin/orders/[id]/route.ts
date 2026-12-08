import { isValidUuid, jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { updateOrderSchema } from "@/server/validation/admin-schemas";
import { canTransitionOrderStatus, type OrderStatus } from "@/server/modules/orders/order-status.logic";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminPermission("orders:read", request);
    const { id } = await context.params;
    if (!isValidUuid(id)) return jsonError("Identifiant de commande invalide.", 400);
    const supabase = createServiceClient();

    const [orderRes, itemsRes, logRes, paymentsRes] = await Promise.all([
      supabase.from("orders").select("*").eq("id", id).maybeSingle(),
      supabase.from("order_items").select("*").eq("order_id", id),
      supabase.from("order_notification_logs").select("*").eq("order_id", id).maybeSingle(),
      supabase.from("payment_transactions").select("*").eq("order_id", id),
    ]);

    if (orderRes.error || !orderRes.data) return jsonError("Commande introuvable.", 404);

    return Response.json(
      {
        order: orderRes.data,
        items: itemsRes.data ?? [],
        notificationLog: logRes.data ?? null,
        payments: paymentsRes.data ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger la commande.", 500);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdminPermission("orders:update_status", request);
    const { id } = await context.params;
    if (!isValidUuid(id)) return jsonError("Identifiant de commande invalide.", 400);
    const input = await parseJson(request, updateOrderSchema);

    const supabase = createServiceClient();
    const { data: before, error: readErr } = await supabase
      .from("orders")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readErr || !before) return jsonError("Commande introuvable.", 404);

    if (input.status && !canTransitionOrderStatus(before.status as OrderStatus, input.status)) {
      return jsonError(
        `Transition de statut non autorisée (${before.status} → ${input.status}).`,
        409
      );
    }

    const patch: Record<string, unknown> = { ...input };
    if (input.delivery_fee !== undefined) {
      const subtotal = Number(before.subtotal || 0);
      const discount = Number(before.discount_amount || 0);
      patch.total = Math.max(0, subtotal - discount) + input.delivery_fee;
    }

    // DB trigger guard_order_status() handles atomic stock restoration when transitioning to 'cancelled'.
    let { data: updated, error } = await supabase
      .from("orders")
      .update(patch)
      .eq("id", id)
      .select()
      .single();

    if (error && (error.message?.includes("tracking_number") || error.message?.includes("shipping_provider"))) {
      const legacyPatch = { ...patch };
      delete legacyPatch.tracking_number;
      delete legacyPatch.shipping_provider;
      const retry = await supabase.from("orders").update(legacyPatch).eq("id", id).select().single();
      updated = retry.data;
      error = retry.error;
    }

    if (error || !updated) return jsonError(error?.message || "Mise à jour impossible.", 400);

    await writeAuditLog({
      actor,
      action: input.status && input.status !== before.status ? `order.status_${input.status}` : "order.updated",
      entityType: "order",
      entityId: id,
      before: { status: before.status, tracking_number: before.tracking_number, delivery_fee: before.delivery_fee },
      after: { status: updated.status, tracking_number: updated.tracking_number, delivery_fee: updated.delivery_fee },
      request,
    });

    return Response.json({ order: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Mise à jour impossible.", 400);
  }
}
