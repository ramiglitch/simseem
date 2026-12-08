import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { upsertShippingRateSchema } from "@/server/validation/admin-schemas";
import { getYalidineStatus } from "@/server/modules/shipping/yalidine.adapter";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("orders:read", request);
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from("shipping_rates")
      .select("*")
      .order("wilaya_code", { ascending: true });

    if (error) {
      console.error("Admin shipping rates query failed", error);
      return jsonError("Impossible de charger les tarifs de livraison.", 503);
    }

    return Response.json(
      {
        rates: data ?? [],
        yalidine: getYalidineStatus(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger la livraison.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("shipping:manage", request);
    const input = await parseJson(request, upsertShippingRateSchema);
    const supabase = createServiceClient();

    const { data, error } = await supabase
      .from("shipping_rates")
      .upsert({ ...input, updated_at: new Date().toISOString() }, { onConflict: "wilaya_code" })
      .select()
      .single();

    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "shipping_rate.upserted",
      entityType: "shipping_rate",
      entityId: input.wilaya_code,
      after: data,
      request,
    });

    return Response.json({ rate: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Enregistrement impossible.", 400);
  }
}
