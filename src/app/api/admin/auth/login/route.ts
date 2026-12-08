import { createHash } from "node:crypto";
import { clientIp, hasSameOrigin, jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { createServerAuthClient } from "@/server/auth/session";
import { loginSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";
import { getPermissionsForRole, isValidAdminRole } from "@/server/permissions/rbac";

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Cross-origin login attempt blocked.", 403);
  }

  let input;
  try {
    input = await parseJson(request, loginSchema);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Identifiants invalides.", 400);
  }

  try {
    const service = createServiceClient();
    const bucket = `admin-login:${createHash("sha256").update(clientIp(request)).digest("hex")}`;
    const { data: allowed, error: rateError } = await service.rpc("consume_checkout_rate_limit", { p_bucket: bucket });
    if (rateError) {
      console.error("Admin login rate limiter failed", rateError);
      return jsonError("Service d'authentification temporairement indisponible.", 503);
    }
    if (!allowed) {
      return jsonError("Trop de tentatives de connexion. Réessayez dans 15 minutes.", 429);
    }

    const authClient = await createServerAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user) {
      return jsonError("E-mail ou mot de passe incorrect.", 401);
    }

    let { data: profile, error: profileError } = await service
      .from("admin_profiles")
      .select("user_id, display_name, is_active, role_slug")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (profileError && profileError.message?.includes("role_slug")) {
      const legacy = await service
        .from("admin_profiles")
        .select("user_id, display_name, is_active")
        .eq("user_id", data.user.id)
        .maybeSingle();
      profile = legacy.data ? { ...legacy.data, role_slug: "super_admin" } : null;
      profileError = legacy.error;
    }

    if (profileError || !profile || !profile.is_active) {
      await authClient.auth.signOut();
      return jsonError("Ce compte ne dispose pas d'un accès administrateur actif.", 403);
    }

    const role = typeof profile.role_slug === "string" && isValidAdminRole(profile.role_slug)
      ? profile.role_slug
      : "super_admin";

    const actor = {
      userId: data.user.id,
      email: data.user.email || input.email,
      displayName: profile.display_name,
      role,
      permissions: getPermissionsForRole(role),
      mfaLevel: null,
    };

    await writeAuditLog({
      actor,
      action: "admin.login",
      entityType: "admin_session",
      entityId: data.user.id,
      request,
    });

    return Response.json({ admin: actor }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin login failed", error);
    return jsonError("Service d'authentification indisponible.", 503);
  }
}
