# Simseem storefront and Supabase setup

The existing Supabase project remains the source of truth. Apply the migrations to that project, then manage books, categories, authors, publishers, inventory, pricing/promotions, shipping rates, orders, store settings, and admin roles from the built-in dashboard at `/admin` (authenticated via Supabase Auth + `admin_profiles` RBAC). See `DEPLOYMENT.md` for the production deployment checklist.

## 1. Environment

Copy `.env.example` to `.env.local` and fill these values from the existing project:

| Variable | Used by |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Storefront API and server clients |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public catalogue reads, subject to RLS (legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also supported) |
| `SUPABASE_SECRET_KEY` | Server checkout, catalogue import, retry command only; never expose in browser code (legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported) |
| `WHATSAPP_ACCESS_TOKEN` | Cloud API notification sender |
| `WHATSAPP_PHONE_NUMBER_ID` | Cloud API sender ID |
| `WHATSAPP_ADMIN_PHONE` | Administrator number in international digits, e.g. `213...` |
| `WHATSAPP_ORDER_TEMPLATE` | Approved utility template name with six body parameters |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Template language, defaults to `fr` |
| `WHATSAPP_API_VERSION` | Meta Graph API version |
| `WHATSAPP_MAX_ATTEMPTS` | Retry ceiling, defaults to 5 |
| `SIMSEEM_IMPORT_DELAY_MS` | Minimum delay between source requests, defaults to 700 ms |
| `SIMSEEM_IMPORT_REPORT` | Optional report path |
| `SIMSEEM_IMPORT_CHECKPOINT` | Optional checkpoint path for resumable catalogue imports |

Get the URL and publishable key from **Supabase Dashboard → Project Settings → API Keys** (the project URL also contains the project reference). Get the secret key from the same page's secret API keys section. Keep that key only in `.env.local` or deployment secrets; never paste it into source code or browser variables. Existing anon/service-role keys also work through the legacy variable names shown in `.env.example`.

Do not commit `.env.local` or paste its contents into chat. The storefront product query uses the public key and is restricted by RLS; checkout, admin APIs, and operational scripts use the server-only secret key.

## 2. Apply migrations to the existing Supabase project

Install the Supabase CLI using the official Linux package for this machine. The npm wrapper in this environment downloaded but did not contain a matching `linux-x64` binary.

```sh
supabase login
supabase link --project-ref YOUR_EXISTING_PROJECT_REF
supabase migration list --remote
supabase db push --dry-run --remote
```

Use the project reference from the existing Supabase project URL; these commands target that project and do not create another one. Check remote migration history first. If the hosted database already contains those tables but its migration history does not record `202612070001`, stop before applying anything and reconcile/verify the baseline against the remote schema; do not mark it applied until the schema is checked. Review the dry-run target and pending migrations before applying. Only after confirming the pending migration set is safe, run `supabase db push --remote`. `--remote` is the current flag for a linked hosted project.

Migrations `202612070001` and `202612070002` are the legacy baseline and its in-place extension. Migration `202612070003_dashboard_catalogue.sql` adds the Dashboard-facing category image, `is_published`, `is_demo`, and order item author fields; updates published-product RLS and the book-covers bucket's accepted formats. It is additive and keeps existing data. If your remote project has a different schema or migration history, compare it before applying.

Products without known prices may use `price = NULL`. When the public source only reports “available” without a numeric inventory count, the importer stores `stock_quantity = NULL`, leaves `availability` as reported, and prevents checkout until you set a stock quantity in Supabase. This preserves unknown data instead of guessing it.

Migration 002 creates the public-read `book-covers` Storage bucket; migration 003 sets a 10 MiB limit and accepts JPG, PNG, and WebP. Authenticated administrators can write covers when their account has an active `admin_profiles` row; Supabase project owners can also manage Storage in Dashboard. New importer images use `products/<product UUID>/<slug>.<extension>`. The public URL and object path are stored in `products.cover_image_url` and `products.cover_storage_path`.

## 3. Manage the catalogue and orders in Supabase Dashboard

- **Products:** edit `public.products`. Set `title`, `slug`, `author`, `description`, `price` in DZD, `stock_quantity`, `availability`, `isbn`, `publisher`, `publication_date`, `page_count`, `category_id`, `is_published`, and cover fields. `is_active` remains for compatibility; public reads require both `is_active` and `is_published`. The database generates a slug when one is omitted.
- **Categories:** edit `public.categories`, including `image_url`, `display_order`, and `is_active`.
- **Covers:** upload or replace the actual image in Storage → `book-covers`; set its `cover_storage_path` and public object URL on the product row. For a reliable refresh after replacing a file, use a new storage path or update the URL with a cache-busting query string. Product data is fetched without Next.js caching, but browser/CDN caches can retain an unchanged image URL.
- **Orders:** inspect `public.orders` and `public.order_items`. Orders retain title and author snapshots. Update the order `status` in Dashboard. Cancelling a reserved order restores its stock.
- **Customers:** private details are in `public.customers`; RLS prevents public visitors from reading them.

If an Auth user needs administrator access through authenticated Supabase clients, add their existing Auth user to `admin_profiles` from SQL Editor (replace the email with the administrator's Auth email):

```sql
insert into public.admin_profiles(user_id, display_name)
select id, 'Simseem administrator'
from auth.users
where email = 'administrator@example.com'
on conflict (user_id) do update set is_active = true;
```

Public catalogue reads are limited to published products and active categories. Public customer/order reads are denied. The secret key is used only in server-side code and operational scripts. `admin_profiles` remains for the existing RLS administrator policy and Storage write policy; it does not create an app dashboard.

Delivery fees are not configured. Checkout records `delivery_fee = 0`, displays the book subtotal, and tells customers that delivery is confirmed separately; it does not invent a transport charge. Payment is cash on delivery only.

## 4. Import the publicly available Simseem catalogue

For the 12 fictional demonstration rows, run `supabase/seed.sql` in **Supabase Dashboard → SQL Editor** after applying migrations. It is repeatable and uses stable slugs. Every row is prefixed `DÉMO`, has `is_demo = true`, no ISBN or cover, zero stock, and unavailable status; the checkout guard blocks demo rows.

Install the Playwright browser once, then run a no-write discovery before importing:

```sh
npx playwright install chromium
npm run import:simseem -- --dry-run --no-details
```

Run the import with `.env.local` set after reviewing the dry-run report:

```sh
npm run import:simseem
```

The importer visits the catalogue, nouveautés, configured category listings and `/livres-en-arabe-1` (the Arabic-labelled route). The `/livres-en-arabe` route is **A propos**, not a book category. It follows visible pagination and “Voir plus” controls, retrieves product details where accessible, deduplicates by canonical product URL, and uploads accessible real covers to `book-covers`. It never substitutes covers or guesses missing metadata. Existing products are not overwritten: a repeat run skips a known source URL and may fill a missing cover only. The report is written to `reports/simseem-import-report.json`; checkpoint data is written to `reports/simseem-import-progress.json`.

If an import is interrupted, resume saved listing and detail progress with:

```sh
npm run import:simseem -- --resume
```

This importer requires the runtime to reach Simseem directly. In this environment, direct Playwright requests returned `ERR_CONNECTION_RESET`, although Firecrawl could read the public sitemap and selected pages. The official product sitemap lists 2,633 canonical product URLs, but it does not supply the complete price, stock, descriptions, or all product metadata needed for a safe full import. Do not treat that URL count as imported or verified book records. The current remote database contains no source products; it retains only the labelled demo rows.

Some category routes are empty or aliases, and pagination is dynamically loaded. The importer records inaccessible pages rather than claiming those books were imported. It does not overwrite Dashboard-managed titles, prices, stock, or categories.

## 5. WhatsApp Cloud API and retrying failed notifications

Create an approved **utility** template with six body placeholders in this order: order number, customer name, phone, complete wilaya/commune/address/notes, books with quantities and line totals, total with delivery status. Configure all `WHATSAPP_*` variables only on the server.

Checkout writes the order and inventory changes atomically before attempting WhatsApp. Failure updates `order_notification_logs` and `orders.notification_status`; it never removes the saved order. Retry pending/failed notifications with:

```sh
npm run retry:whatsapp
```

The script retries up to `WHATSAPP_MAX_ATTEMPTS` attempts per notification, processes at most 50 per run, and can be scheduled by the deployment environment. No retry is sent until valid credentials and an approved template are configured.

## 6. Local development and checks

```sh
npm run dev
npm run lint
npm run build
```

The production build and lint pass. The linked database migration history, table counts, public product/category queries, RLS enablement, and Storage bucket were verified read-only. No live order was created, and no WhatsApp message was sent during verification.
