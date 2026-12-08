import { z } from "zod";

const nonPlaceholderUrl = z
  .string()
  .trim()
  .url("NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS URL.")
  .refine(
    (url) => !url.includes("your-project") && !url.includes("localhost") && !url.includes("127.0.0.1"),
    "NEXT_PUBLIC_SUPABASE_URL must point to a real hosted Supabase project in production."
  );

const nonPlaceholderSecret = (name: string) =>
  z
    .string()
    .trim()
    .min(16, `${name} appears invalid or too short.`)
    .refine(
      (val) => !val.startsWith("your-") && val !== "changeme",
      `${name} still contains a placeholder value.`
    );

export const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL."),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().trim().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().optional(),
  SUPABASE_SECRET_KEY: z.string().trim().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().optional(),
  NEXT_PUBLIC_SITE_URL: z.string().trim().url().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().trim().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().trim().optional(),
  WHATSAPP_ADMIN_PHONE: z.string().trim().optional(),
  WHATSAPP_ORDER_TEMPLATE: z.string().trim().optional(),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().trim().default("fr"),
  WHATSAPP_API_VERSION: z.string().trim().optional(),
  WHATSAPP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  YALIDINE_API_ID: z.string().trim().optional(),
  YALIDINE_API_TOKEN: z.string().trim().optional(),
});

export type EnvValidationReport = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  integrations: {
    supabase: boolean;
    whatsapp: boolean;
    yalidine: boolean;
  };
};

export function validateEnvironment(
  env: Record<string, string | undefined> = process.env,
  options: { strictProduction?: boolean } = {}
): EnvValidationReport {
  const strict = options.strictProduction ?? env.NODE_ENV === "production";
  const errors: string[] = [];
  const warnings: string[] = [];

  const parsed = serverEnvSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".") || "env"}: ${issue.message}`);
    }
  }

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const pubKey = (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const secretKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (strict) {
    const urlCheck = nonPlaceholderUrl.safeParse(supabaseUrl);
    if (!urlCheck.success) {
      errors.push(urlCheck.error.issues[0]?.message || "Invalid NEXT_PUBLIC_SUPABASE_URL.");
    }
  } else if (!supabaseUrl) {
    errors.push("NEXT_PUBLIC_SUPABASE_URL is required.");
  }

  if (!pubKey) {
    errors.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) is required.");
  } else if (strict) {
    const pubCheck = nonPlaceholderSecret("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY").safeParse(pubKey);
    if (!pubCheck.success) errors.push(pubCheck.error.issues[0]?.message || "Invalid publishable key.");
  }

  if (!secretKey) {
    errors.push("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is required on the server.");
  } else if (strict) {
    const secCheck = nonPlaceholderSecret("SUPABASE_SECRET_KEY").safeParse(secretKey);
    if (!secCheck.success) errors.push(secCheck.error.issues[0]?.message || "Invalid secret key.");
  }

  // Ensure server secrets are never accidentally mirrored into NEXT_PUBLIC_* variables
  for (const [k, v] of Object.entries(env)) {
    if (!k.startsWith("NEXT_PUBLIC_") || !v) continue;
    if (k.includes("SECRET") || k.includes("SERVICE_ROLE") || k.includes("WHATSAPP_ACCESS_TOKEN") || k.includes("YALIDINE_API_TOKEN")) {
      errors.push(`Security violation: sensitive credential exposed in public variable ${k}.`);
    }
    if (secretKey && v === secretKey) {
      errors.push(`Security violation: ${k} matches SUPABASE_SECRET_KEY.`);
    }
  }

  const whatsappVars = [
    env.WHATSAPP_ACCESS_TOKEN,
    env.WHATSAPP_PHONE_NUMBER_ID,
    env.WHATSAPP_ADMIN_PHONE,
    env.WHATSAPP_ORDER_TEMPLATE,
    env.WHATSAPP_API_VERSION,
  ];
  const whatsappCount = whatsappVars.filter((v) => Boolean(v?.trim())).length;
  const whatsappConfigured = whatsappCount === whatsappVars.length;
  if (whatsappCount > 0 && !whatsappConfigured) {
    warnings.push("WhatsApp Cloud API is partially configured; set all WHATSAPP_* variables or leave all blank.");
  } else if (!whatsappConfigured) {
    warnings.push("WhatsApp Cloud API is not configured; order notifications will remain pending until configured.");
  }

  const yalidineConfigured = Boolean(env.YALIDINE_API_ID?.trim() && env.YALIDINE_API_TOKEN?.trim());
  if (!yalidineConfigured) {
    warnings.push("Yalidine API credentials are not configured; shipping uses configured database tariffs only.");
  }

  if (strict && !env.NEXT_PUBLIC_SITE_URL?.trim()) {
    warnings.push("NEXT_PUBLIC_SITE_URL is not set; recommended for canonical URLs and auth redirect verification.");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    integrations: {
      supabase: Boolean(supabaseUrl && pubKey && secretKey),
      whatsapp: whatsappConfigured,
      yalidine: yalidineConfigured,
    },
  };
}
