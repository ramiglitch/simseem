import test from "node:test";
import assert from "node:assert/strict";
import {
  assertNotSelfPrivilegeChange,
  hasPermission,
  isValidAdminRole,
} from "../src/server/permissions/rbac.ts";

test("super_admin has all critical permissions", () => {
  assert.equal(hasPermission("super_admin", "admins:manage"), true);
  assert.equal(hasPermission("super_admin", "products:archive"), true);
  assert.equal(hasPermission("super_admin", "audit:read"), true);
});

test("support_viewer is strictly read-only", () => {
  assert.equal(hasPermission("support_viewer", "orders:read"), true);
  assert.equal(hasPermission("support_viewer", "customers:read"), true);
  assert.equal(hasPermission("support_viewer", "orders:update_status"), false);
  assert.equal(hasPermission("support_viewer", "products:create"), false);
  assert.equal(hasPermission("support_viewer", "pricing:update"), false);
  assert.equal(hasPermission("support_viewer", "admins:manage"), false);
});

test("inventory_manager can adjust stock but cannot change prices or manage admins", () => {
  assert.equal(hasPermission("inventory_manager", "inventory:adjust"), true);
  assert.equal(hasPermission("inventory_manager", "pricing:update"), false);
  assert.equal(hasPermission("inventory_manager", "admins:manage"), false);
});

test("unknown roles are rejected", () => {
  assert.equal(isValidAdminRole("root"), false);
  assert.equal(isValidAdminRole("admin"), false);
  assert.equal(isValidAdminRole("catalog_manager"), true);
});

test("prevents administrators from modifying their own role or active status", () => {
  assert.throws(
    () =>
      assertNotSelfPrivilegeChange(
        "user-1",
        "user-1",
        { roleSlug: "super_admin" },
        { roleSlug: "order_manager", isActive: true }
      ),
    /cannot modify their own role/
  );

  assert.throws(
    () =>
      assertNotSelfPrivilegeChange(
        "user-1",
        "user-1",
        { isActive: false },
        { roleSlug: "super_admin", isActive: true }
      ),
    /cannot modify their own role/
  );

  // Modifying another user is allowed (subject to admins:manage permission)
  assert.doesNotThrow(() =>
    assertNotSelfPrivilegeChange(
      "user-1",
      "user-2",
      { roleSlug: "catalog_manager" },
      { roleSlug: "support_viewer", isActive: true }
    )
  );
});
