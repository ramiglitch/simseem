import { randomUUID } from "node:crypto";
import { jsonError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { validateCoverUpload } from "@/server/modules/uploads/image-validator";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("products:update", request);
    const formData = await request.formData();
    const file = formData.get("file");
    const productId = String(formData.get("productId") || randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "");

    if (!(file instanceof File)) {
      return jsonError("Aucun fichier image reçu.", 400);
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    // Verify true magic bytes (JPG/PNG/WebP) rather than failing on benign browser extension/MIME mismatches
    // such as a WebP image saved with a .jpg filename. Non-images (SVG, HTML, executables) are still rejected.
    const validated = validateCoverUpload(buffer);
    const storagePath = `products/${productId}/${Date.now()}-${randomUUID().slice(0, 8)}.${validated.extension}`;

    const supabase = createServiceClient();
    const { error: uploadError } = await supabase.storage
      .from("book-covers")
      .upload(storagePath, buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) return jsonError(uploadError.message, 400);

    const { data: urlData } = supabase.storage.from("book-covers").getPublicUrl(storagePath);

    await writeAuditLog({
      actor,
      action: "book.cover_uploaded",
      entityType: "storage_object",
      entityId: storagePath,
      after: { mimeType: validated.mimeType, size: buffer.length },
      request,
    });

    return Response.json(
      { publicUrl: urlData.publicUrl, storagePath },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Téléversement refusé.", 400);
  }
}
