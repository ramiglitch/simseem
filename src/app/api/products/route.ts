import { createPublicClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const pageParam = url.searchParams.get("page");
    const limitParam = url.searchParams.get("limit");
    const search = url.searchParams.get("search")?.trim() || "";
    const categorySlug = url.searchParams.get("category")?.trim() || "";
    const sort = url.searchParams.get("sort")?.trim() || "recent";
    const inStock = url.searchParams.get("inStock") === "true";
    const isNew = url.searchParams.get("isNew") === "true";
    const minPrice = url.searchParams.get("minPrice");
    const maxPrice = url.searchParams.get("maxPrice");

    const supabase = createPublicClient();
    const { data: categories, error: categoryError } = await supabase
      .from("categories")
      .select("id,name,slug,description,image_url,display_order")
      .eq("is_active", true)
      .order("display_order")
      .order("name");
    if (categoryError) throw categoryError;

    const paginatedMode = Boolean(pageParam || limitParam || search || categorySlug || inStock || isNew || minPrice || maxPrice);
    const page = Math.max(1, Number(pageParam) || 1);
    const limit = Math.min(100, Math.max(1, Number(limitParam) || (paginatedMode ? 24 : 200)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const excludeDemo =
      process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_PRODUCTS !== "true";

    const buildQuery = (filterArchived: boolean) => {
      let query = supabase
        .from("products")
        .select(
          "id,title,slug,author,description,cover_image_url,cover_storage_path,isbn,publication_date,page_count,publisher,price,stock_quantity,availability,source_url,category_id,is_featured,is_new,is_active,is_published,is_demo,created_at,updated_at",
          { count: "exact" }
        )
        .eq("is_active", true)
        .eq("is_published", true);

      if (filterArchived) query = query.is("archived_at", null);
      if (excludeDemo) query = query.eq("is_demo", false);

      if (categorySlug && categories) {
        const cat = categories.find((c) => c.slug === categorySlug);
        if (cat) query = query.eq("category_id", cat.id);
      }
      if (isNew) query = query.eq("is_new", true);
      if (inStock) query = query.eq("availability", "available").gt("stock_quantity", 0);
      if (minPrice && Number.isFinite(Number(minPrice))) query = query.gte("price", Number(minPrice));
      if (maxPrice && Number.isFinite(Number(maxPrice))) query = query.lte("price", Number(maxPrice));
      if (search) {
        const safe = search.replace(/[%_,]/g, "");
        if (safe) {
          query = query.or(`title.ilike.%${safe}%,author.ilike.%${safe}%,isbn.ilike.%${safe}%`);
        }
      }

      if (sort === "price-asc") query = query.order("price", { ascending: true, nullsFirst: false });
      else if (sort === "price-desc") query = query.order("price", { ascending: false, nullsFirst: false });
      else if (sort === "name-asc") query = query.order("title", { ascending: true });
      else if (sort === "name-desc") query = query.order("title", { ascending: false });
      else query = query.order("created_at", { ascending: false });

      return query.range(from, to);
    };

    let { data, count, error } = await buildQuery(true);
    if (error && error.message?.includes("archived_at")) {
      const legacy = await buildQuery(false);
      data = legacy.data;
      count = legacy.count;
      error = legacy.error;
    }
    if (error) throw error;

    const products = (data ?? []).map((product) => {
      if (!product.cover_image_url || !product.updated_at) return product;
      try {
        const coverUrl = new URL(product.cover_image_url);
        coverUrl.searchParams.set("v", product.updated_at);
        return { ...product, cover_image_url: coverUrl.toString() };
      } catch {
        return product;
      }
    });

    const total = count ?? products.length;
    return Response.json(
      {
        products,
        categories: categories ?? [],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Catalog query failed", error);
    return Response.json({ error: "The catalogue is temporarily unavailable." }, { status: 503 });
  }
}
