#!/usr/bin/env node
/**
 * Safe Production Administrator Audit & Provisioning Tool
 *
 * Security rules enforced:
 * - Uses Supabase Auth Admin API only (never writes directly to auth.users via SQL).
 * - Never prints passwords, tokens, or recovery links to stdout/logs.
 * - Never hardcodes an email address or default password.
 * - Refuses to deactivate a personal admin account unless another active super_admin
 *   has already signed in and been verified.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --audit
 *   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --invite --email ops@yourdomain.dz --name "Simseem Super Admin" [--confirm]
 *   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --deactivate-personal --email old@gmail.com [--confirm]
 */

import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const getArg = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function loadAdminState() {
  const { data: usersRes, error: usersErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 100 });
  if (usersErr) throw usersErr;

  let profilesRes = await supabase
    .from("admin_profiles")
    .select("user_id, display_name, email, role_slug, is_active, created_at");

  if (
    profilesRes.error &&
    (profilesRes.error.message?.includes("role_slug") || profilesRes.error.message?.includes("email"))
  ) {
    const legacy = await supabase
      .from("admin_profiles")
      .select("user_id, display_name, is_active, created_at");
    profilesRes = {
      data: (legacy.data ?? []).map((p) => ({ ...p, email: null, role_slug: "super_admin" })),
      error: legacy.error,
    };
  }
  if (profilesRes.error) throw profilesRes.error;

  const usersById = new Map((usersRes.users ?? []).map((u) => [u.id, u]));
  return (profilesRes.data ?? []).map((p) => {
    const u = usersById.get(p.user_id);
    return {
      user_id: p.user_id,
      email: u?.email || p.email || "(unknown)",
      display_name: p.display_name,
      role_slug: p.role_slug || "super_admin",
      is_active: Boolean(p.is_active),
      provider: u?.app_metadata?.provider || "unknown",
      email_confirmed: Boolean(u?.email_confirmed_at),
      last_sign_in_at: u?.last_sign_in_at || null,
      mfa_factors: (u?.factors || []).length,
    };
  });
}

async function main() {
  const modeAudit = hasFlag("--audit") || (!hasFlag("--invite") && !hasFlag("--deactivate-personal"));
  const confirm = hasFlag("--confirm");

  if (modeAudit) {
    const admins = await loadAdminState();
    console.log(JSON.stringify({ mode: "audit", count: admins.length, admins }, null, 2));
    return;
  }

  if (hasFlag("--invite")) {
    const email = getArg("--email")?.trim().toLowerCase();
    const name = getArg("--name")?.trim() || "Simseem Super Admin";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error("Provide a valid --email address for the dedicated production administrator.");
      process.exit(1);
    }

    if (!confirm) {
      console.log(
        JSON.stringify(
          {
            mode: "dry-run",
            action: "invite_super_admin",
            email,
            displayName: name,
            role: "super_admin",
            note: "Re-run with --confirm to send the Supabase Auth invite and create/activate admin_profiles.",
          },
          null,
          2
        )
      );
      return;
    }

    const redirectTo = process.env.NEXT_PUBLIC_SITE_URL
      ? `${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/admin/login`
      : undefined;

    const { data: invited, error: inviteErr } = await supabase.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    });
    if (inviteErr || !invited.user) {
      throw inviteErr || new Error("Failed to invite administrator.");
    }

    const payload = {
      user_id: invited.user.id,
      display_name: name,
      email,
      role_slug: "super_admin",
      is_active: true,
    };

    let upsertRes = await supabase.from("admin_profiles").upsert(payload, { onConflict: "user_id" });
    if (upsertRes.error && upsertRes.error.message?.includes("role_slug")) {
      upsertRes = await supabase
        .from("admin_profiles")
        .upsert({ user_id: invited.user.id, display_name: name, is_active: true }, { onConflict: "user_id" });
    }
    if (upsertRes.error) throw upsertRes.error;

    console.log(
      JSON.stringify(
        {
          status: "invited",
          user_id: invited.user.id,
          email,
          role: "super_admin",
          nextSteps: [
            "Open the invitation email and set a strong password.",
            "Sign in at /admin/login and enroll TOTP MFA in Supabase Auth.",
            "Only after verifying login, run --deactivate-personal to remove the personal dev email.",
          ],
        },
        null,
        2
      )
    );
    return;
  }

  if (hasFlag("--deactivate-personal")) {
    const email = getArg("--email")?.trim().toLowerCase();
    if (!email) {
      console.error("Provide --email of the personal development admin account to deactivate.");
      process.exit(1);
    }

    const admins = await loadAdminState();
    const target = admins.find((a) => a.email.toLowerCase() === email);
    if (!target) {
      console.error(`No admin_profiles entry found for ${email}.`);
      process.exit(1);
    }

    const verifiedReplacements = admins.filter(
      (a) =>
        a.user_id !== target.user_id &&
        a.is_active &&
        a.role_slug === "super_admin" &&
        a.email_confirmed &&
        Boolean(a.last_sign_in_at)
    );

    if (verifiedReplacements.length === 0) {
      console.error(
        "REFUSED: No other active, verified super_admin who has successfully signed in exists. " +
          "Verify the dedicated production admin login first before deactivating the personal account."
      );
      process.exit(1);
    }

    if (!confirm) {
      console.log(
        JSON.stringify(
          {
            mode: "dry-run",
            action: "deactivate_admin_profile",
            target: { user_id: target.user_id, email: target.email, role: target.role_slug },
            verifiedReplacements: verifiedReplacements.map((r) => ({ user_id: r.user_id, email: r.email })),
            note: "This preserves audit_logs history and only sets admin_profiles.is_active = false. Re-run with --confirm to execute.",
          },
          null,
          2
        )
      );
      return;
    }

    const { error } = await supabase
      .from("admin_profiles")
      .update({ is_active: false })
      .eq("user_id", target.user_id);
    if (error) throw error;

    console.log(
      JSON.stringify(
        {
          status: "deactivated",
          user_id: target.user_id,
          email: target.email,
          auditHistoryPreserved: true,
        },
        null,
        2
      )
    );
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : (err && typeof err === "object" && "message" in err ? String(err.message) : String(err));
  console.error("Operation failed:", msg);
  process.exit(1);
});
