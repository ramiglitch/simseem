import { revalidatePath } from "next/cache";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { adjustInventorySchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("inventory:read", request);
    const supabase = createServiceClient();
    let lowStockRes = await supabase
      .from("products")
      .select("id, title, isbn, stock_quantity, availability, price")
      .is("archived_at", null)
      .order("stock_quantity", { ascending: true, nullsFirst: true })
      .limit(50);

    if (lowStockRes.error && lowStockRes.error.message?.includes("archived_at")) {
      lowStockRes = await supabase
        .from("products")
        .select("id, title, isbn, stock_quantity, availability, price")
        .order("stock_quantity", { ascending: true, nullsFirst: true })
        .limit(50);
    }

    if (lowStockRes.error) {
      console.error("Admin inventory query failed", lowStockRes.error);
      return jsonError("Impossible de charger l'inventaire.", 503);
    }

    const movementsRes = await supabase
      .from("inventory_movements")
      .select("id, product_id, delta, previous_quantity, new_quantity, reason, created_at, products(title)")
      .order("created_at", { ascending: false })
      .limit(50);

    if (movementsRes.error) {
      console.error("Admin inventory movements query failed", movementsRes.error);
      return jsonError("Impossible de charger l'historique des mouvements de stock.", 503);
    }

    return Response.json(
      {
        products: lowStockRes.data ?? [],
        movements: movementsRes.data ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger l'inventaire.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("inventory:adjust", request);
    const input = await parseJson(request, adjustInventorySchema);
    const supabase = createServiceClient();

    const { data, error } = await supabase.rpc("adjust_product_inventory", {
      p_product_id: input.productId,
      p_delta: input.delta,
      p_reason: input.reason,
      p_actor_user_id: actor.userId,
    });

    if (error) {
      return jsonError(error.message, error.message.toLowerCase().includes("negative") ? 409 : 400);
    }

    await writeAuditLog({
      actor,
      action: "inventory.adjusted",
      entityType: "product",
      entityId: input.productId,
      after: { ...data, reason: input.reason },
      request,
    });

    revalidatePath("/catalogue");
    return Response.json({ adjustment: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Ajustement impossible.", 400);
  }
}
