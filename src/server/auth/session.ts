import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createServiceClient } from "@/lib/supabase/server";
import { hasSameOrigin } from "@/lib/http";
import {
  getPermissionsForRole,
  hasPermission,
  isValidAdminRole,
  type AdminPermission,
  type AdminRole,
} from "../permissions/rbac";

export type AdminSession = {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRole;
  permissions: readonly AdminPermission[];
  mfaLevel: string | null;
};

export class AdminAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function getSupabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new AdminAuthError("Supabase environment variables are not configured.", 503);
  }
  return { url, key };
}

export async function createServerAuthClient() {
  const { url, key } = getSupabasePublicConfig();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate cookies directly; Route Handlers can.
        }
      },
    },
  });
}

export async function getAdminSession(): Promise<AdminSession | null> {
  try {
    const authClient = await createServerAuthClient();
    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser();

    if (userError || !user) return null;

    // Never trust user_metadata for authorization — always verify against admin_profiles in DB.
    const service = createServiceClient();
    let { data: profile, error: profileError } = await service
      .from("admin_profiles")
      .select("user_id, display_name, is_active, role_slug, email")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError && profileError.message?.includes("role_slug")) {
      const legacy = await service
        .from("admin_profiles")
        .select("user_id, display_name, is_active")
        .eq("user_id", user.id)
        .maybeSingle();
      profile = legacy.data
        ? { ...legacy.data, role_slug: "super_admin", email: user.email || null }
        : null;
      profileError = legacy.error;
    }

    if (profileError || !profile || !profile.is_active) {
      return null;
    }

    const rawRole = typeof profile.role_slug === "string" ? profile.role_slug : "super_admin";
    if (!isValidAdminRole(rawRole)) {
      return null;
    }

    const { data: aalData } = await authClient.auth.mfa.getAuthenticatorAssuranceLevel();

    return {
      userId: user.id,
      email: user.email || profile.email || "",
      displayName: profile.display_name,
      role: rawRole,
      permissions: getPermissionsForRole(rawRole),
      mfaLevel: aalData?.currentLevel ?? null,
    };
  } catch {
    return null;
  }
}

export async function requireAdminPermission(
  permission: AdminPermission,
  request?: Request
): Promise<AdminSession> {
  if (request && !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) {
    if (!hasSameOrigin(request)) {
      throw new AdminAuthError("CSRF validation failed: cross-origin mutation rejected.", 403);
    }
  }

  const session = await getAdminSession();
  if (!session) {
    throw new AdminAuthError("Authentification administrateur requise.", 401);
  }

  if (!hasPermission(session.role, permission)) {
    throw new AdminAuthError(`Permission insuffisante (${permission}).`, 403);
  }

  return session;
}
