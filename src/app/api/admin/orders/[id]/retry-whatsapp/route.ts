import { isValidUuid, jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { sendOrderNotification } from "@/lib/whatsapp";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdminPermission("orders:update_status", request);
    const { id } = await context.params;
    if (!isValidUuid(id)) return jsonError("Identifiant de commande invalide.", 400);
    const supabase = createServiceClient();

    const { data: order, error: readErr } = await supabase
      .from("orders")
      .select(
        "id, order_number, subtotal, delivery_fee, total, customer_name, customer_phone, delivery_address, wilaya_snapshot, commune_snapshot, notes, order_items(product_title_snapshot, product_author_snapshot, quantity, unit_price)"
      )
      .eq("id", id)
      .maybeSingle();

    if (readErr || !order) return jsonError("Commande introuvable.", 404);

    const { data: existingLog } = await supabase
      .from("order_notification_logs")
      .select("attempts")
      .eq("order_id", id)
      .maybeSingle();

    const nextAttempts = (existingLog?.attempts ?? 0) + 1;

    try {
      await sendOrderNotification(order as unknown as Parameters<typeof sendOrderNotification>[0]);
      await supabase.from("order_notification_logs").upsert({
        order_id: id,
        status: "sent",
        attempts: nextAttempts,
        sent_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      });
      await writeAuditLog({
        actor,
        action: "order.whatsapp_retried_ok",
        entityType: "order",
        entityId: id,
        request,
      });
      return Response.json({ status: "sent", attempts: nextAttempts }, { headers: { "Cache-Control": "no-store" } });
    } catch (sendErr) {
      const msg = sendErr instanceof Error ? sendErr.message.slice(0, 500) : "Notification failed";
      await supabase.from("order_notification_logs").upsert({
        order_id: id,
        status: "failed",
        attempts: nextAttempts,
        last_error: msg,
        updated_at: new Date().toISOString(),
      });
      return jsonError(msg, 502);
    }
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Relance WhatsApp impossible.", 500);
  }
}
