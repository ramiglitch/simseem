import { revalidatePath } from "next/cache";
import { jsonError, parseJson } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase/server";
import { AdminAuthError, requireAdminPermission } from "@/server/auth/session";
import { createBookSchema } from "@/server/validation/admin-schemas";
import { writeAuditLog } from "@/server/modules/audit/audit.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("products:read", request);
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
    const search = url.searchParams.get("search")?.trim() || "";
    const categoryId = url.searchParams.get("categoryId")?.trim() || "";
    const status = url.searchParams.get("status")?.trim() || "active";
    const sort = url.searchParams.get("sort")?.trim() || "created_desc";

    const supabase = createServiceClient();
    const runQuery = (includeArchived: boolean) => {
      let query = supabase
        .from("products")
        .select(
          includeArchived
            ? "id, title, slug, author, publisher, isbn, description, publication_date, page_count, price, stock_quantity, availability, cover_image_url, cover_storage_path, category_id, is_featured, is_new, is_active, is_published, is_demo, archived_at, created_at, updated_at"
            : "id, title, slug, author, publisher, isbn, description, publication_date, page_count, price, stock_quantity, availability, cover_image_url, cover_storage_path, category_id, is_featured, is_new, is_active, is_published, is_demo, created_at, updated_at",
          { count: "exact" }
        );

      if (status === "published") {
        query = query.eq("is_published", true).eq("is_active", true);
        if (includeArchived) query = query.is("archived_at", null);
      } else if (status === "draft") {
        query = query.eq("is_published", false);
        if (includeArchived) query = query.is("archived_at", null);
      } else if (status === "archived") {
        query = includeArchived ? query.not("archived_at", "is", null) : query.eq("is_active", false);
      } else if (status === "active" && includeArchived) {
        query = query.is("archived_at", null);
      }

      if (categoryId) query = query.eq("category_id", categoryId);
      if (search) {
        const safe = search.replace(/[%_,]/g, "");
        if (safe) query = query.or(`title.ilike.%${safe}%,author.ilike.%${safe}%,isbn.ilike.%${safe}%`);
      }

      if (sort === "price_asc") query = query.order("price", { ascending: true, nullsFirst: false });
      else if (sort === "price_desc") query = query.order("price", { ascending: false, nullsFirst: false });
      else if (sort === "stock_asc") query = query.order("stock_quantity", { ascending: true, nullsFirst: true });
      else if (sort === "stock_desc") query = query.order("stock_quantity", { ascending: false, nullsFirst: false });
      else query = query.order("created_at", { ascending: false });

      const from = (page - 1) * limit;
      return query.range(from, from + limit - 1);
    };

    let { data, count, error } = await runQuery(true);
    if (error && error.message?.includes("archived_at")) {
      const legacy = await runQuery(false);
      data = legacy.data;
      count = legacy.count;
      error = legacy.error;
    }
    if (error) throw error;

    const total = count ?? 0;
    return Response.json(
      {
        books: data ?? [],
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    console.error("Admin books list failed", error);
    return jsonError("Impossible de charger les livres.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminPermission("products:create", request);
    const input = await parseJson(request, createBookSchema);

    const supabase = createServiceClient();
    const { data: created, error } = await supabase
      .from("products")
      .insert({
        title: input.title,
        slug: input.slug || undefined,
        author: input.author ?? null,
        publisher: input.publisher ?? null,
        isbn: input.isbn || null,
        description: input.description ?? null,
        publication_date: input.publication_date || null,
        page_count: input.page_count ?? null,
        category_id: input.category_id ?? null,
        price: input.price ?? null,
        stock_quantity: input.stock_quantity ?? null,
        availability: input.availability,
        is_featured: input.is_featured,
        is_new: input.is_new,
        is_published: input.is_published,
        is_active: true,
        cover_image_url: input.cover_image_url ?? null,
        cover_storage_path: input.cover_storage_path ?? null,
      })
      .select()
      .single();

    if (error) return jsonError(error.message, 400);

    await writeAuditLog({
      actor,
      action: "book.created",
      entityType: "product",
      entityId: created.id,
      after: created,
      request,
    });

    revalidatePath("/");
    revalidatePath("/catalogue");
    revalidatePath("/nouveaut-s");

    return Response.json({ book: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthError) return jsonError(error.message, error.status);
    return jsonError(error instanceof Error ? error.message : "Création impossible.", 400);
  }
}
