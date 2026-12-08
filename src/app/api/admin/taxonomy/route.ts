import { revalidatePath } from "next/cache";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import {
  createAuthorSchema,
  createCategorySchema,
  createPublisherSchema,
  updateCategorySchema,
} from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";
import { productSlug } from "@/app/catalog";
import { z } from "zod";

const taxonomyCreateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("category"), payload: createCategorySchema }).strict(),
  z.object({ kind: z.literal("author"), payload: createAuthorSchema }).strict(),
  z.object({ kind: z.literal("publisher"), payload: createPublisherSchema }).strict(),
]);

export async function GET(request: Request) {
  try {
    await requireAdminPermission("products:read", request);
    const supabase = createServiceClient();
    const [cats, authors, publishers] = await Promise.all([
      supabase.from("categories").select("*").order("display_order").order("name"),
      supabase.from("authors").select("*").order("name"),
      supabase.from("publishers").select("*").order("name"),
    ]);

    if (cats.error) {
      console.error("Admin categories query failed", cats.error);
      return jsonError("Impossible de charger les catégories.", 503);
    }

    return Response.json(
      {
        categories: cats.data ?? [],
        authors: authors.data ?? [],
        publishers: publishers.data ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError("Impossible de charger les taxonomies.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("products:create", request);
    const input = await parseJson(request, taxonomyCreateSchema);
    const supabase = createServiceClient();

    if (input.kind === "category") {
      const slug = input.payload.slug || productSlug(input.payload.name);
      const { data, error } = await supabase
        .from("categories")
        .insert({ ...input.payload, slug })
        .select()
        .single();
      if (error) return jsonError(error.message, 400);
      await writeAuditLog({ actor, action: "category.created", entityType: "category", entityId: data.id, after: data, request });
      return Response.json({ item: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }

    if (input.kind === "author") {
      const slug = productSlug(input.payload.name);
      const { data, error } = await supabase
        .from("authors")
        .insert({ ...input.payload, slug })
        .select()
        .single();
      if (error) return jsonError(error.message, 400);
      await writeAuditLog({ actor, action: "author.created", entityType: "author", entityId: data.id, after: data, request });
      return Response.json({ item: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }

    const slug = productSlug(input.payload.name);
    const { data, error } = await supabase
      .from("publishers")
      .insert({ name: input.payload.name, website: input.payload.website || null, slug })
      .select()
      .single();
    if (error) return jsonError(error.message, 400);
    await writeAuditLog({ actor, action: "publisher.created", entityType: "publisher", entityId: data.id, after: data, request });
    revalidatePath("/catalogue");
    return Response.json({ item: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Création impossible.", 400);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAdminPermission("products:update", request);
    const input = await parseJson(request, updateCategorySchema);
    const supabase = createServiceClient();

    const { id, ...fields } = input;
    if (Object.keys(fields).length === 0) return jsonError("Aucune modification fournie.", 400);

    const { data: before, error: readErr } = await supabase
      .from("categories")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readErr || !before) return jsonError("Catégorie introuvable.", 404);

    const { data: updated, error } = await supabase
      .from("categories")
      .update(fields)
      .eq("id", id)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "category.updated",
      entityType: "category",
      entityId: id,
      before,
      after: updated,
      request,
    });

    revalidatePath("/");
    revalidatePath("/catalogue");
    return Response.json({ item: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Mise à jour impossible.", 400);
  }
}
