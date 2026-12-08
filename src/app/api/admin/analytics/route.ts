import { jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("analytics:read", request);
    const url = new URL(request.url);
    const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
    const supabase = createServiceClient();

    const { data: summary, error: rpcError } = await supabase.rpc("admin_analytics_summary", {
      p_days: days,
    });

    const { data: recentOrders } = await supabase
      .from("orders")
      .select("id, order_number, customer_name, customer_phone, status, total, created_at, notification_status")
      .order("created_at", { ascending: false })
      .limit(8);

    const { data: lowStockBooks } = await supabase
      .from("products")
      .select("id, title, stock_quantity, price, availability")
      .eq("is_active", true)
      .lte("stock_quantity", 5)
      .order("stock_quantity", { ascending: true })
      .limit(8);

    if (!rpcError && summary) {
      return Response.json(
        {
          summary,
          recentOrders: recentOrders ?? [],
          lowStockBooks: lowStockBooks ?? [],
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fallback if migration 202612080001 has not been applied yet
    const [ordersRes, itemsRes, productsRes, customersRes] = await Promise.all([
      supabase.from("orders").select("id, status, total, created_at"),
      supabase.from("order_items").select("order_id, product_id, product_title_snapshot, quantity, line_total"),
      supabase.from("products").select("id, stock_quantity, is_active"),
      supabase.from("customers").select("id", { count: "exact", head: true }),
    ]);

    const orders = ordersRes.data ?? [];
    const products = productsRes.data ?? [];
    const cancelledIds = new Set(orders.filter((o) => o.status === "cancelled").map((o) => o.id));
    const cutoff = Date.now() - days * 86_400_000;

    const trendMap = new Map<string, { day: string; orders: number; revenue: number }>();
    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const ts = new Date(o.created_at).getTime();
      if (ts < cutoff) continue;
      const day = o.created_at.slice(0, 10);
      const curr = trendMap.get(day) ?? { day, orders: 0, revenue: 0 };
      curr.orders += 1;
      curr.revenue += Number(o.total || 0);
      trendMap.set(day, curr);
    }

    const topMap = new Map<string, { product_id: string; title: string; units_sold: number; revenue: number }>();
    for (const it of itemsRes.data ?? []) {
      if (cancelledIds.has(it.order_id)) continue;
      const key = it.product_id || it.product_title_snapshot;
      const curr = topMap.get(key) ?? {
        product_id: it.product_id || key,
        title: it.product_title_snapshot,
        units_sold: 0,
        revenue: 0,
      };
      curr.units_sold += Number(it.quantity || 0);
      curr.revenue += Number(it.line_total || 0);
      topMap.set(key, curr);
    }

    return Response.json(
      {
        summary: {
          totalOrders: orders.length,
          pendingOrders: orders.filter((o) => o.status === "pending").length,
          completedOrders: orders.filter((o) => o.status === "delivered").length,
          cancelledOrders: orders.filter((o) => o.status === "cancelled").length,
          totalRevenue: orders
            .filter((o) => o.status !== "cancelled")
            .reduce((sum, o) => sum + Number(o.total || 0), 0),
          totalProducts: products.length,
          lowStockProducts: products.filter((p) => p.is_active && (p.stock_quantity ?? 0) <= 5).length,
          totalCustomers: customersRes.count ?? 0,
          topSellingBooks: Array.from(topMap.values())
            .sort((a, b) => b.units_sold - a.units_sold)
            .slice(0, 8),
          salesTrend: Array.from(trendMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
        },
        recentOrders: recentOrders ?? [],
        lowStockBooks: lowStockBooks ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    console.error("Admin analytics failed", error);
    return jsonError("Impossible de charger les statistiques.", 500);
  }
}
