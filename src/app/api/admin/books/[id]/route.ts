import { revalidatePath } from "next/cache";
import { isValidUuid, jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { updateBookSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";
import { z } from "zod";

const patchWithArchiveSchema = updateBookSchema.extend({
  archive: z.boolean().optional(),
}).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    // Authenticate and enforce baseline update permission before parsing untrusted payload.
    await requireAdminPermission("products:update", request);
    const { id } = await context.params;
    if (!isValidUuid(id)) return jsonError("Identifiant de livre invalide.", 400);
    const input = await parseJson(request, patchWithArchiveSchema);
    const permission = input.archive !== undefined ? "products:archive" : "products:update";
    const actor = await requireAdminPermission(permission, request);

    const supabase = createServiceClient();
    const { data: before, error: readErr } = await supabase
      .from("products")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readErr || !before) return jsonError("Livre introuvable.", 404);

    const { archive, ...fields } = input;
    const patch: Record<string, unknown> = { ...fields };
    if (archive === true) {
      patch.archived_at = new Date().toISOString();
      patch.is_active = false;
      patch.is_published = false;
    } else if (archive === false) {
      patch.archived_at = null;
      patch.is_active = true;
    }

    const { data: updated, error } = await supabase
      .from("products")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    if (fields.price !== undefined && fields.price !== before.price) {
      await supabase.from("price_history").insert({
        product_id: id,
        old_price: before.price,
        new_price: fields.price,
        changed_by: actor.userId,
        reason: "Modification fiche livre",
      });
    }

    await writeAuditLog({
      actor,
      action: archive === true ? "book.archived" : archive === false ? "book.restored" : "book.updated",
      entityType: "product",
      entityId: id,
      before,
      after: updated,
      request,
    });

    revalidatePath("/");
    revalidatePath("/catalogue");
    revalidatePath("/nouveaut-s");
    return Response.json({ book: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Mise à jour impossible.", 400);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdminPermission("products:archive", request);
    const { id } = await context.params;
    if (!isValidUuid(id)) return jsonError("Identifiant de livre invalide.", 400);
    const supabase = createServiceClient();

    const { data: before, error: readErr } = await supabase
      .from("products")
      .select("id, title, slug, isbn, price")
      .eq("id", id)
      .maybeSingle();
    if (readErr || !before) return jsonError("Livre introuvable.", 404);

    // order_items.product_id uses ON DELETE SET NULL, preserving historical order snapshots.
    const { error: deleteErr } = await supabase.from("products").delete().eq("id", id);
    if (deleteErr) return jsonError(deleteErr.message, 400);

    await writeAuditLog({
      actor,
      action: "book.deleted",
      entityType: "product",
      entityId: id,
      before,
      request,
    });

    revalidatePath("/");
    revalidatePath("/catalogue");
    revalidatePath("/nouveaut-s");
    return Response.json({ deleted: true, id }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Suppression impossible.", 400);
  }
}
