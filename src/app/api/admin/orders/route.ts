import { jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("orders:read", request);
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
    const status = url.searchParams.get("status")?.trim() || "";
    const search = url.searchParams.get("search")?.trim() || "";
    const fromDate = url.searchParams.get("from")?.trim() || "";

    const supabase = createServiceClient();
    const runOrdersQuery = (includeExtended: boolean) => {
      let query = supabase
        .from("orders")
        .select(
          includeExtended
            ? "id, order_number, customer_id, customer_name, customer_phone, wilaya_snapshot, commune_snapshot, status, payment_method, subtotal, delivery_fee, discount_amount, total, tracking_number, shipping_provider, notification_status, created_at"
            : "id, order_number, customer_id, customer_name, customer_phone, wilaya_snapshot, commune_snapshot, status, payment_method, subtotal, delivery_fee, total, notification_status, created_at",
          { count: "exact" }
        )
        .order("created_at", { ascending: false });

      if (status) query = query.eq("status", status);
      if (fromDate) query = query.gte("created_at", fromDate);
      if (search) {
        const safe = search.replace(/[%_,]/g, "");
        if (safe) {
          query = query.or(
            `order_number.ilike.%${safe}%,customer_name.ilike.%${safe}%,customer_phone.ilike.%${safe}%`
          );
        }
      }

      const from = (page - 1) * limit;
      return query.range(from, from + limit - 1);
    };

    let { data, count, error } = await runOrdersQuery(true);
    if (error && (error.message?.includes("discount_amount") || error.message?.includes("tracking_number") || error.message?.includes("shipping_provider"))) {
      const legacy = await runOrdersQuery(false);
      data = legacy.data;
      count = legacy.count;
      error = legacy.error;
    }
    if (error) throw error;

    const total = count ?? 0;
    return Response.json(
      {
        orders: data ?? [],
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les commandes.", 500);
  }
}
