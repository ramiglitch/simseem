import { jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { getPaymentProvidersStatus } from "@/server/modules/payments/payment.providers";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("payments:read", request);
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from("payment_transactions")
      .select("*, orders(order_number, customer_name)")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Admin payments query failed", error);
      return jsonError("Impossible de charger les transactions de paiement.", 503);
    }

    return Response.json(
      {
        providers: getPaymentProvidersStatus(),
        transactions: data ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les paiements.", 500);
  }
}
