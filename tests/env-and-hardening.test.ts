import test from "node:test";
import assert from "node:assert/strict";
import { validateEnvironment } from "../src/lib/env.ts";
import { hasSameOrigin, isValidUuid } from "../src/lib/http.ts";
import { checkoutSchema } from "../src/lib/validation.ts";

test("validateEnvironment accepts valid production config", () => {
  const report = validateEnvironment(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://prodref123456.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_valid_key_1234567890",
      SUPABASE_SECRET_KEY: "sb_secret_valid_key_1234567890abcdef",
      NEXT_PUBLIC_SITE_URL: "https://simseem.dz",
    },
    { strictProduction: true }
  );
  assert.equal(report.valid, true);
  assert.equal(report.errors.length, 0);
  assert.equal(report.integrations.supabase, true);
});

test("validateEnvironment rejects placeholder URLs and leaked server secrets in NEXT_PUBLIC_*", () => {
  const report = validateEnvironment(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://your-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "your-supabase-publishable-key",
      SUPABASE_SECRET_KEY: "sb_secret_super_sensitive_1234567890",
      NEXT_PUBLIC_LEAKED_SECRET: "sb_secret_super_sensitive_1234567890",
    },
    { strictProduction: true }
  );
  assert.equal(report.valid, false);
  assert.ok(report.errors.some((e) => e.includes("real hosted Supabase project")));
  assert.ok(report.errors.some((e) => e.includes("Security violation")));
});

test("isValidUuid validates UUIDs strictly", () => {
  assert.equal(isValidUuid("40000000-0000-4000-8000-000000000001"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);
  assert.equal(isValidUuid("'; DROP TABLE orders;--"), false);
});

test("hasSameOrigin blocks cross-origin and missing-origin mutation requests", () => {
  const same = new Request("https://simseem.dz/api/admin/books", {
    method: "POST",
    headers: { origin: "https://simseem.dz", host: "simseem.dz" },
  });
  const cross = new Request("https://simseem.dz/api/admin/books", {
    method: "POST",
    headers: { origin: "https://evil.example", host: "simseem.dz" },
  });
  const missing = new Request("https://simseem.dz/api/admin/books", {
    method: "POST",
    headers: { host: "simseem.dz" },
  });
  assert.equal(hasSameOrigin(same), true);
  assert.equal(hasSameOrigin(cross), false);
  assert.equal(hasSameOrigin(missing), false);
});

test("checkoutSchema accepts valid deliveryMode and couponCode and rejects invalid ones", () => {
  const ok = checkoutSchema.safeParse({
    idempotencyKey: "40000000-0000-4000-8000-000000000001",
    customer: {
      fullName: "Amine Benali",
      phone: "0552846743",
      wilaya: "15",
      commune: "Tizi Ouzou",
      postalCode: "15000",
      deliveryAddress: "Rue Abane Ramdane 12",
    },
    deliveryMode: "stop_desk",
    couponCode: "rentree15",
    items: [{ productId: "20000000-0000-4000-8000-000000000001", quantity: 2 }],
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.data.couponCode, "RENTREE15");
    assert.equal(ok.data.deliveryMode, "stop_desk");
  }

  const badMode = checkoutSchema.safeParse({
    idempotencyKey: "40000000-0000-4000-8000-000000000001",
    customer: {
      fullName: "Amine Benali",
      phone: "0552846743",
      wilaya: "15",
      commune: "Tizi Ouzou",
      postalCode: "15000",
      deliveryAddress: "Rue Abane Ramdane 12",
    },
    deliveryMode: "drone",
    items: [{ productId: "20000000-0000-4000-8000-000000000001", quantity: 1 }],
  });
  assert.equal(badMode.success, false);
});
