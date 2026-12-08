import { z } from "zod";

export const checkoutSchema = z.object({
  idempotencyKey: z.string().uuid(),
  customer: z.object({
    fullName: z.string().trim().min(2).max(160),
    phone: z.string().trim().min(8).max(24).refine(value => /^(?:0[567]\d{8}|\+213[567]\d{8}|00213[567]\d{8})$/.test(value.replace(/[\s().-]/g, "")), "Enter a valid Algerian phone number"),
    wilaya: z.string().trim().min(2).max(120),
    commune: z.string().trim().min(2).max(120),
    locality: z.string().trim().max(160).optional().nullable(),
    postalCode: z.string().trim().regex(/^\d{5}$/, "Le code postal est requis (5 chiffres, ex: 06000)."),
    postalCodeSource: z.enum(["verified_autofill", "verified_selected", "customer_manual"]).optional().nullable(),
    deliveryAddress: z.string().trim().min(8).max(1000),
    notes: z.string().trim().max(1000).optional(),
  }).strict(),
  deliveryMode: z.enum(["domicile", "stop_desk"]).optional().default("domicile"),
  couponCode: z.string().trim().toUpperCase().max(40).optional().nullable(),
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(100) }).strict()).min(1).max(50),
}).strict().superRefine(({ items }, ctx) => {
  const ids = items.map((item) => item.productId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["items"], message: "Each product can only appear once" });
});
