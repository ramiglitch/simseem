import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Strictly allowlisted public-safe store configuration keys.
// Private operational secrets are NEVER stored in store_settings or returned here.
const PUBLIC_SETTING_KEYS = new Set([
  "store_name",
  "contact_phone",
  "contact_email",
  "whatsapp_admin_display",
  "announcement_banner",
  "delivery_policy",
  "default_shipping_provider",
  "promotions_enabled",
  "instagram_url",
  "facebook_url",
  "store_open",
  "seo_title",
  "seo_description",
]);

export async function GET() {
  try {
    const supabase = createServiceClient();
    const [settingsRes, ratesRes] = await Promise.all([
      supabase.from("store_settings").select("key, value"),
      supabase
        .from("shipping_rates")
        .select("wilaya_code, wilaya_name, domicile_fee, stop_desk_fee, estimated_days, provider, is_active")
        .eq("is_active", true)
        .order("wilaya_code", { ascending: true }),
    ]);

    // If migration 202612080001 has not been applied yet, return explicit unconfigured status
    // rather than crashing the storefront.
    const schemaMissing =
      (settingsRes.error?.message?.includes("Could not find the table") ?? false) ||
      (ratesRes.error?.message?.includes("Could not find the table") ?? false);

    if (schemaMissing) {
      return Response.json(
        { settings: {}, shippingRates: [], configured: false },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (settingsRes.error || ratesRes.error) {
      console.error("Store config query failed", settingsRes.error || ratesRes.error);
      return Response.json(
        { error: "Configuration de la boutique temporairement indisponible." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const settings: Record<string, unknown> = {};
    for (const row of settingsRes.data ?? []) {
      if (PUBLIC_SETTING_KEYS.has(row.key)) {
        settings[row.key] = row.value;
      }
    }

    return Response.json(
      {
        settings,
        shippingRates: ratesRes.data ?? [],
        configured: true,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Store config failed", error);
    return Response.json(
      { error: "Configuration de la boutique temporairement indisponible." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
