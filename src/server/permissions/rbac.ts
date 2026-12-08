export const ADMIN_ROLES = [
  "super_admin",
  "catalog_manager",
  "order_manager",
  "inventory_manager",
  "support_viewer",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  "products:read",
  "products:create",
  "products:update",
  "products:archive",
  "pricing:read",
  "pricing:update",
  "inventory:read",
  "inventory:adjust",
  "orders:read",
  "orders:update_status",
  "customers:read",
  "analytics:read",
  "shipping:manage",
  "payments:read",
  "admins:manage",
  "settings:manage",
  "audit:read",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ROLE_PERMISSION_MAP: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: [...ADMIN_PERMISSIONS],
  catalog_manager: [
    "products:read",
    "products:create",
    "products:update",
    "products:archive",
    "pricing:read",
    "pricing:update",
    "inventory:read",
    "analytics:read",
  ],
  order_manager: [
    "products:read",
    "orders:read",
    "orders:update_status",
    "customers:read",
    "shipping:manage",
    "payments:read",
    "analytics:read",
  ],
  inventory_manager: [
    "products:read",
    "inventory:read",
    "inventory:adjust",
    "orders:read",
  ],
  support_viewer: [
    "products:read",
    "pricing:read",
    "inventory:read",
    "orders:read",
    "customers:read",
  ],
};

export function isValidAdminRole(role: string): role is AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

export function getPermissionsForRole(role: AdminRole): readonly AdminPermission[] {
  return ROLE_PERMISSION_MAP[role] ?? [];
}

export function hasPermission(role: AdminRole, permission: AdminPermission): boolean {
  return getPermissionsForRole(role).includes(permission);
}

export function assertNotSelfPrivilegeChange(
  actorUserId: string,
  targetUserId: string,
  attemptedChanges: { roleSlug?: string; isActive?: boolean },
  currentTarget: { roleSlug: string; isActive: boolean }
): void {
  if (actorUserId !== targetUserId) return;
  if (
    (attemptedChanges.roleSlug !== undefined && attemptedChanges.roleSlug !== currentTarget.roleSlug) ||
    (attemptedChanges.isActive !== undefined && attemptedChanges.isActive !== currentTarget.isActive)
  ) {
    throw new Error("Administrators cannot modify their own role or active status.");
  }
}
