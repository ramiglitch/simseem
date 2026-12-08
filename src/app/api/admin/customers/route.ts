import { jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("customers:read", request);
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 25));
    const search = url.searchParams.get("search")?.trim() || "";

    const supabase = createServiceClient();
    let query = supabase
      .from("customers")
      .select("id, full_name, phone, wilaya, commune, delivery_address, created_at, orders(id, total, status)", {
        count: "exact",
      })
      .order("created_at", { ascending: false });

    if (search) {
      const safe = search.replace(/[%_,]/g, "");
      if (safe) query = query.or(`full_name.ilike.%${safe}%,phone.ilike.%${safe}%`);
    }

    const from = (page - 1) * limit;
    const { data, count, error } = await query.range(from, from + limit - 1);
    if (error) throw error;

    const total = count ?? 0;
    return Response.json(
      {
        customers: data ?? [],
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les clients.", 500);
  }
}
