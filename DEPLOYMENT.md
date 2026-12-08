# Simseem — Production Deployment Checklist

Complete every prerequisite below before routing live customer traffic to production.

## 1. Database Backup & Additive Migrations (Requires Explicit Approval)
1. Take a full Supabase database backup / point-in-time snapshot before applying migrations.
2. Verify remote migration status:
   ```sh
   supabase link --project-ref <YOUR_PROJECT_REF>
   supabase migration list --remote
   supabase db push --dry-run --remote
   ```
3. Pending migrations to verify and apply in order:
   - `supabase/migrations/202612080001_admin_rbac_and_commerce.sql` (RBAC, audit logs, promotions, inventory movements, shipping rates, payment transactions, store settings)
   - `supabase/migrations/202612080002_algeria_geo_postal.sql` (69-wilaya normalized postal & locality tables, order postal provenance)
   - `supabase/migrations/202612080003_production_hardening.sql` (drops broken legacy `admin_dashboard_stats()`, hardens RLS/sellable product guard against archived/demo products, public-safe `store_settings` policy, atomic promotion usage RPC, foreign-key indexes)
4. After review, apply with `supabase db push --remote`.

## 2. Production Administrator Account & Personal Email Removal
1. Audit existing admin accounts (read-only):
   ```sh
   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --audit
   ```
2. Provision or verify the dedicated production super-admin email (never use a personal development Gmail):
   ```sh
   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --invite --email <ADMIN_EMAIL> --name "Simseem Super Admin" --confirm
   ```
3. Complete the email invitation link, set a strong unique password, sign in at `/admin/login`, and enable TOTP MFA on the account in Supabase Auth.
4. Confirm the new super-admin can view Orders, Books, Settings, and Audit Logs.
5. Only after verification, deactivate the personal development email (preserving `audit_logs`):
   ```sh
   node --env-file-if-exists=.env.local scripts/setup-production-admin.mjs --deactivate-personal --email <PERSONAL_EMAIL> --confirm
   ```

## 3. Clean Demo Data & Populate Real Catalogue
1. Preview demo rows (dry-run):
   ```sh
   node --env-file-if-exists=.env.local scripts/cleanup-demo-data.mjs
   ```
2. After approval, delete seeded demo products and categories:
   ```sh
   node --env-file-if-exists=.env.local scripts/cleanup-demo-data.mjs --confirm
   ```
3. Add real categories, books, prices, stock quantities, and shipping rates via `/admin`.

## 4. Environment Variables & Hosting Configuration
Configure all required variables in your hosting platform (Vercel / Cloudflare / Node):
- `NEXT_PUBLIC_SITE_URL` (HTTPS production domain)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (server-only, never `NEXT_PUBLIC_*`)
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ADMIN_PHONE`, `WHATSAPP_ORDER_TEMPLATE`, `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_API_VERSION`
- Optional: `YALIDINE_API_ID`, `YALIDINE_API_TOKEN`

## 5. Supabase Auth & Storage Verification
- Set **Site URL** and **Redirect URLs** in Supabase Dashboard → Authentication → URL Configuration to your HTTPS production domain (`https://<domain>/admin/login`).
- Verify `book-covers` Storage bucket is public-read with 10 MiB limit and MIME types `image/jpeg`, `image/png`, `image/webp`.
- Configure custom SMTP in Supabase Auth for reliable password-reset and admin invitation emails.

## 6. Post-Deploy Verification
- `GET /api/health` returns HTTP `200` with `"status": "ok"`, `"environment": "ok"`, `"database": "ok"`.
- `GET /api/products` returns only real published non-archived books (zero demo rows).
- `/admin/login` shows no demo banner and rejects invalid credentials with rate limiting.
- Place one real verification order (then cancel it to verify atomic stock restoration) and confirm WhatsApp notification delivery.
