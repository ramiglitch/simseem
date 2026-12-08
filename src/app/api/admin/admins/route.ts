import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { updateAdminRoleSchema } from "@/server/validation/admin-schemas";
import { assertNotSelfPrivilegeChange, ADMIN_ROLES, ROLE_PERMISSION_MAP } from "@/server/permissions/rbac";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("admins:manage", request);
    const supabase = createServiceClient();
    let { data, error } = await supabase
      .from("admin_profiles")
      .select("user_id, display_name, email, role_slug, is_active, created_at, updated_at")
      .order("created_at", { ascending: true });
    if (error && error.message?.includes("role_slug")) {
      const legacy = await supabase
        .from("admin_profiles")
        .select("user_id, display_name, is_active, created_at")
        .order("created_at", { ascending: true });
      data = (legacy.data ?? []).map((row) => ({
        ...row,
        email: null,
        role_slug: "super_admin",
        updated_at: row.created_at,
      }));
      error = legacy.error;
    }
    if (error) throw error;

    return Response.json(
      {
        admins: data ?? [],
        roles: ADMIN_ROLES.map((slug) => ({
          slug,
          permissions: ROLE_PERMISSION_MAP[slug],
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les administrateurs.", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAdminPermission("admins:manage", request);
    const input = await parseJson(request, updateAdminRoleSchema);
    const supabase = createServiceClient();

    const { data: target, error: readErr } = await supabase
      .from("admin_profiles")
      .select("user_id, display_name, role_slug, is_active")
      .eq("user_id", input.userId)
      .maybeSingle();

    if (readErr || !target) return jsonError("Administrateur introuvable.", 404);

    assertNotSelfPrivilegeChange(
      actor.userId,
      target.user_id,
      { roleSlug: input.roleSlug, isActive: input.isActive },
      { roleSlug: target.role_slug, isActive: target.is_active }
    );

    const patch: Record<string, unknown> = {};
    if (input.roleSlug !== undefined) patch.role_slug = input.roleSlug;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    if (input.displayName !== undefined) patch.display_name = input.displayName;

    const { data: updated, error } = await supabase
      .from("admin_profiles")
      .update(patch)
      .eq("user_id", input.userId)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "admin.profile_updated",
      entityType: "admin_profile",
      entityId: input.userId,
      before: target,
      after: updated,
      request,
    });

    return Response.json({ admin: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Modification refusée.", 403);
  }
}
