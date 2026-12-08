# Simseem

Simseem is a French/Arabic book storefront for Librairie Cheikh, backed by the existing Supabase project. Catalogue and order management is done in Supabase Dashboard; the website does not provide an admin CMS.

## Run locally

```sh
npm install
cp .env.example .env.local
npm run dev
```

Configure the existing Supabase project values in `.env.local` before opening catalogue or checkout pages. Keep service-role and WhatsApp credentials server-only.

See [SETUP.md](./SETUP.md) for applying migrations, Storage and RLS details, catalogue import, WhatsApp setup, and notification retries.

## Useful commands

```sh
npm run lint
npm run build
npx playwright install chromium
npm run import:simseem -- --dry-run --no-details
npm run import:simseem
npm run retry:whatsapp
```
