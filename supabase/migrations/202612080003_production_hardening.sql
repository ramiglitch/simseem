-- Additive production hardening migration.
-- Preserves all historical orders, customers, audit logs, and schema history.
-- Apply only after 202612080001_admin_rbac_and_commerce.sql and 202612080002_algeria_geo_postal.sql.

-- ============================================================================
-- 1. Drop obsolete broken legacy RPC (referenced renamed products.stock column)
-- ============================================================================
drop function if exists public.admin_dashboard_stats();

-- ============================================================================
-- 2. Harden public product visibility & sellable order item guard
--    Ensure archived products and demo rows are never exposed publicly or purchasable.
-- ============================================================================
drop policy if exists "Public reads published products" on public.products;
create policy "Public reads published products" on public.products
  for select to anon, authenticated
  using (
    (is_active and is_published and archived_at is null and not is_demo)
    or (select public.is_admin())
  );

create or replace function public.guard_order_item_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- ON DELETE SET NULL preserves the order snapshot and must be allowed.
  if tg_op = 'UPDATE' and new.product_id is null then
    return new;
  end if;
  if new.product_id is null or not exists (
    select 1 from public.products p
    where p.id = new.product_id
      and p.is_active
      and p.is_published
      and p.archived_at is null
      and not p.is_demo
      and p.availability = 'available'
  ) then
    raise exception 'Product is unavailable' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

-- ============================================================================
-- 3. Additional operational store settings defaults & public-safe read policy
-- ============================================================================
insert into public.store_settings(key, value) values
  ('instagram_url', '"https://www.instagram.com/librairie_cheikh/"'::jsonb),
  ('facebook_url', '"https://www.facebook.com/librairiemultilivres/"'::jsonb),
  ('low_stock_threshold', '5'::jsonb),
  ('store_open', 'true'::jsonb),
  ('seo_title', '"Livre En Ligne | Simseem"'::jsonb),
  ('seo_description', '"Le site officiel de la librairie Cheikh. Livraison partout en Algérie."'::jsonb)
on conflict (key) do nothing;

drop policy if exists "Public reads safe store settings" on public.store_settings;
create policy "Public reads safe store settings" on public.store_settings
  for select to anon, authenticated
  using (
    key in (
      'store_name',
      'contact_phone',
      'contact_email',
      'whatsapp_admin_display',
      'announcement_banner',
      'delivery_policy',
      'default_shipping_provider',
      'promotions_enabled',
      'instagram_url',
      'facebook_url',
      'store_open',
      'seo_title',
      'seo_description'
    )
    or (select public.is_admin())
  );
grant select on public.store_settings to anon;

-- ============================================================================
-- 4. Atomic promotion usage counter RPC (service_role only)
-- ============================================================================
create or replace function public.increment_promotion_uses(p_promo_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  update public.promotions
  set current_uses = current_uses + 1,
      updated_at = now()
  where id = p_promo_id
    and is_active = true
    and (max_uses is null or current_uses < max_uses);

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;
revoke all on function public.increment_promotion_uses(uuid) from public, anon, authenticated;
grant execute on function public.increment_promotion_uses(uuid) to service_role;

-- ============================================================================
-- 5. Missing performance indexes for foreign-key lookups
-- ============================================================================
create index if not exists orders_customer_id_idx on public.orders(customer_id);
create index if not exists order_items_product_idx on public.order_items(product_id);
create index if not exists products_is_demo_idx on public.products(is_demo) where is_demo = true;
