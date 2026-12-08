import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { updateSettingsSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("settings:manage", request);
    const supabase = createServiceClient();
    const { data, error } = await supabase.from("store_settings").select("key, value, updated_at");
    if (error) {
      console.error("Admin settings query failed", error);
      return jsonError("Impossible de charger les paramètres de la boutique.", 503);
    }

    const settings: Record<string, unknown> = {};
    for (const row of data ?? []) {
      settings[row.key] = row.value;
    }

    return Response.json({ settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les paramètres.", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAdminPermission("settings:manage", request);
    const input = await parseJson(request, updateSettingsSchema);
    const supabase = createServiceClient();

    const entries = Object.entries(input).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return jsonError("Aucun paramètre à mettre à jour.", 400);

    const rows = entries.map(([key, value]) => ({
      key,
      value,
      updated_by: actor.userId,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase.from("store_settings").upsert(rows, { onConflict: "key" });
    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "settings.updated",
      entityType: "store_settings",
      after: input,
      request,
    });

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Enregistrement impossible.", 400);
  }
}
