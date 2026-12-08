import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { clientIp } from "@/lib/http";
import type { AdminSession } from "@/server/auth/session";

export async function writeAuditLog(params: {
  actor: AdminSession;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  request?: Request;
}): Promise<void> {
  try {
    const supabase = createServiceClient();
    await supabase.from("audit_logs").insert({
      actor_user_id: params.actor.userId,
      actor_email: params.actor.email,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      before_json: params.before ?? null,
      after_json: params.after ?? null,
      ip_address: params.request ? clientIp(params.request) : null,
    });
  } catch (error) {
    console.error("Failed to record audit log", {
      action: params.action,
      entityType: params.entityType,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}
