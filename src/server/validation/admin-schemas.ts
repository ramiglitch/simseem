import { z } from "zod";
import { ADMIN_ROLES } from "../permissions/rbac";
import { ORDER_STATUSES } from "../modules/orders/order-status.logic";

export const loginSchema = z
  .object({
    email: z.string().trim().email("Adresse e-mail invalide.").max(200),
    password: z.string().min(6, "Mot de passe invalide.").max(200),
  })
  .strict();

export const createBookSchema = z
  .object({
    title: z.string().trim().min(1, "Le titre est requis.").max(240),
    slug: z.string().trim().max(240).optional().nullable(),
    author: z.string().trim().max(180).optional().nullable(),
    publisher: z.string().trim().max(180).optional().nullable(),
    isbn: z.string().trim().max(40).optional().nullable(),
    description: z.string().trim().max(8000).optional().nullable(),
    publication_date: z.string().trim().max(20).optional().nullable(),
    page_count: z.number().int().positive().max(20000).optional().nullable(),
    category_id: z.string().uuid().optional().nullable(),
    price: z.number().int().min(0).max(1_000_000_000).optional().nullable(),
    stock_quantity: z.number().int().min(0).max(1_000_000).optional().nullable(),
    availability: z.enum(["available", "out_of_stock", "unavailable", "preorder"]).default("available"),
    is_featured: z.boolean().default(false),
    is_new: z.boolean().default(false),
    is_published: z.boolean().default(true),
    cover_image_url: z.string().url().optional().nullable(),
    cover_storage_path: z.string().max(500).optional().nullable(),
  })
  .strict();

export const updateBookSchema = createBookSchema.partial().strict();

export const bulkBookActionSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(100),
    action: z.enum(["publish", "unpublish", "archive", "restore", "delete"]),
  })
  .strict();

export const adjustInventorySchema = z
  .object({
    productId: z.string().uuid(),
    delta: z.number().int().refine((n) => n !== 0, "La variation ne peut pas être 0.").refine((n) => Math.abs(n) <= 100000, "Variation excessive."),
    reason: z.string().trim().min(2, "Indiquez une raison.").max(240),
  })
  .strict();

export const updatePriceSchema = z
  .object({
    productId: z.string().uuid(),
    newPrice: z.number().int().min(0).max(1_000_000_000),
    reason: z.string().trim().min(2).max(240).default("Mise à jour tarifaire"),
  })
  .strict();

export const createPromotionSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    code: z.string().trim().toUpperCase().max(40).optional().nullable(),
    discount_type: z.enum(["percentage", "fixed"]),
    discount_value: z.number().int().positive(),
    min_order_amount: z.number().int().min(0).default(0),
    max_uses: z.number().int().positive().optional().nullable(),
    applies_to: z.enum(["all", "category", "product"]).default("all"),
    category_id: z.string().uuid().optional().nullable(),
    starts_at: z.string().datetime().optional().nullable(),
    ends_at: z.string().datetime().optional().nullable(),
    is_active: z.boolean().default(true),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.discount_type === "percentage" && val.discount_value > 90) {
      ctx.addIssue({ code: "custom", path: ["discount_value"], message: "La remise en pourcentage ne peut pas dépasser 90%." });
    }
  });

export const updatePromotionSchema = z
  .object({
    id: z.string().uuid(),
    is_active: z.boolean().optional(),
    name: z.string().trim().min(2).max(160).optional(),
    min_order_amount: z.number().int().min(0).optional(),
    max_uses: z.number().int().positive().optional().nullable(),
    starts_at: z.string().datetime().optional().nullable(),
    ends_at: z.string().datetime().optional().nullable(),
  })
  .strict();

export const updateOrderSchema = z
  .object({
    status: z.enum(ORDER_STATUSES).optional(),
    tracking_number: z.string().trim().max(120).optional().nullable(),
    shipping_provider: z.string().trim().max(60).optional(),
    delivery_fee: z.number().int().min(0).max(100000).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .strict();

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z.string().trim().max(120).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    display_order: z.number().int().min(0).max(10000).default(0),
    is_active: z.boolean().default(true),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    display_order: z.number().int().min(0).max(10000).optional(),
    is_active: z.boolean().optional(),
  })
  .strict();

export const createAuthorSchema = z
  .object({
    name: z.string().trim().min(1).max(180),
    bio: z.string().trim().max(2000).optional().nullable(),
  })
  .strict();

export const createPublisherSchema = z
  .object({
    name: z.string().trim().min(1).max(180),
    website: z.string().url().optional().nullable().or(z.literal("")),
  })
  .strict();

export const upsertShippingRateSchema = z
  .object({
    wilaya_code: z.string().trim().min(2).max(3),
    wilaya_name: z.string().trim().min(2).max(100),
    zone: z.string().trim().min(2).max(60).default("national"),
    domicile_fee: z.number().int().min(0).max(50000),
    stop_desk_fee: z.number().int().min(0).max(50000),
    estimated_days: z.string().trim().min(2).max(80).default("3-5 jours ouvrables"),
    provider: z.string().trim().min(2).max(60).default("yalidine"),
    is_active: z.boolean().default(true),
  })
  .strict();

export const updateAdminRoleSchema = z
  .object({
    userId: z.string().uuid(),
    roleSlug: z.enum(ADMIN_ROLES).optional(),
    isActive: z.boolean().optional(),
    displayName: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

export const updateSettingsSchema = z
  .object({
    store_name: z.string().trim().min(2).max(160).optional(),
    contact_phone: z.string().trim().min(6).max(40).optional(),
    contact_email: z.string().trim().email().max(160).optional(),
    whatsapp_admin_display: z.string().trim().max(30).optional(),
    announcement_banner: z.string().trim().max(240).optional(),
    delivery_policy: z.string().trim().max(2000).optional(),
    default_shipping_provider: z.string().trim().max(60).optional(),
    promotions_enabled: z.boolean().optional(),
    instagram_url: z.string().trim().url().max(300).optional().or(z.literal("")),
    facebook_url: z.string().trim().url().max(300).optional().or(z.literal("")),
    low_stock_threshold: z.number().int().min(0).max(500).optional(),
    store_open: z.boolean().optional(),
    seo_title: z.string().trim().max(160).optional(),
    seo_description: z.string().trim().max(320).optional(),
  })
  .strict();
