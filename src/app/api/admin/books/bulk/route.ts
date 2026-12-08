import { revalidatePath } from "next/cache";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { bulkBookActionSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function POST(request: Request) {
  try {
    await requireAdminPermission("products:update", request);
    const input = await parseJson(request, bulkBookActionSchema);
    const perm =
      input.action === "archive" || input.action === "restore" || input.action === "delete"
        ? "products:archive"
        : "products:update";
    const actor = await requireAdminPermission(perm, request);

    const supabase = createServiceClient();
    if (input.action === "delete") {
      const { error } = await supabase.from("products").delete().in("id", input.ids);
      if (error) return jsonError(error.message, 400);
    } else {
      const patch: Record<string, unknown> =
        input.action === "publish"
          ? { is_published: true, is_active: true, archived_at: null }
          : input.action === "unpublish"
            ? { is_published: false }
            : input.action === "archive"
              ? { archived_at: new Date().toISOString(), is_active: false, is_published: false }
              : { archived_at: null, is_active: true };

      const { error } = await supabase.from("products").update(patch).in("id", input.ids);
      if (error) return jsonError(error.message, 400);
    }

    await writeAuditLog({
      actor,
      action: `book.bulk_${input.action}`,
      entityType: "product",
      after: { ids: input.ids, action: input.action },
      request,
    });

    revalidatePath("/");
    revalidatePath("/catalogue");
    return Response.json({ updated: input.ids.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Action groupée impossible.", 400);
  }
}
