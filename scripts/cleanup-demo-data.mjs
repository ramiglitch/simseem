#!/usr/bin/env node
/**
 * Safe Demo Data Cleanup Script (Dry-run by default)
 *
 * Identifies fictional seeded demo products (is_demo = true) and demo categories (slug LIKE 'demo-%').
 * Never deletes real products, real categories, customers, orders, or audit logs.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local scripts/cleanup-demo-data.mjs
 *   node --env-file-if-exists=.env.local scripts/cleanup-demo-data.mjs --confirm
 */

import { createClient } from "@supabase/supabase-js";

const confirm = process.argv.includes("--confirm");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: demoProducts, error: prodErr } = await supabase
    .from("products")
    .select("id, title, slug")
    .eq("is_demo", true);
  if (prodErr) throw prodErr;

  const { data: demoCategories, error: catErr } = await supabase
    .from("categories")
    .select("id, name, slug")
    .ilike("slug", "demo-%");
  if (catErr) throw catErr;

  const report = {
    mode: confirm ? "execute" : "dry-run",
    demoProductsCount: (demoProducts ?? []).length,
    demoCategoriesCount: (demoCategories ?? []).length,
    demoProducts: (demoProducts ?? []).map((p) => p.slug),
    demoCategories: (demoCategories ?? []).map((c) => c.slug),
  };

  if (!confirm) {
    console.log(JSON.stringify({ ...report, note: "Re-run with --confirm to delete demo products and demo categories." }, null, 2));
    return;
  }

  if ((demoProducts ?? []).length > 0) {
    const { error } = await supabase.from("products").delete().eq("is_demo", true);
    if (error) throw error;
  }

  if ((demoCategories ?? []).length > 0) {
    const { error } = await supabase.from("categories").delete().ilike("slug", "demo-%");
    if (error) throw error;
  }

  console.log(JSON.stringify({ ...report, status: "cleaned" }, null, 2));
}

main().catch((err) => {
  console.error("Cleanup failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
