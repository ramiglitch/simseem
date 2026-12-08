export type Book = {
  id: string;
  title: string;
  slug: string;
  author: string | null;
  description: string | null;
  cover_image_url: string | null;
  cover_storage_path: string | null;
  isbn: string | null;
  publication_date: string | null;
  page_count: number | null;
  publisher: string | null;
  source_url: string | null;
  price: number | null;
  stock_quantity: number | null;
  availability: string;
  is_published: boolean;
  is_demo: boolean;
  category_id: string | null;
  category: string | null;
  is_featured: boolean;
  is_new: boolean;
  created_at: string;
};

export type StoreCategory = { id: string; name: string; slug: string; description?: string | null; image_url?: string | null; display_order?: number };

export const productSlug = (title: string) => title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
