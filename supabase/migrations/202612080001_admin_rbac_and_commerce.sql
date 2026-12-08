-- Additive migration: RBAC, immutable audit logs, normalized authors/publishers,
-- pricing/promotions, transactional inventory movements, shipping rates,
-- payment transactions, store settings, and analytics.
-- Preserves all existing tables, data, RLS policies, and checkout RPCs.

-- ============================================================================
-- 1. RBAC: Roles, Permissions, Role-Permissions, Admin Profile Enhancements
-- ============================================================================
create table if not exists public.roles (
  slug text primary key check (slug ~ '^[a-z0-9_]+$'),
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.permissions (
  slug text primary key check (slug ~ '^[a-z0-9_]+:[a-z0-9_]+$'),
  description text not null
);

create table if not exists public.role_permissions (
  role_slug text not null references public.roles(slug) on delete cascade,
  permission_slug text not null references public.permissions(slug) on delete cascade,
  primary key (role_slug, permission_slug)
);

insert into public.roles(slug, name, description) values
  ('super_admin', 'Super Administrateur', 'Accès complet à toutes les fonctionnalités et à la gestion des administrateurs.'),
  ('catalog_manager', 'Responsable Catalogue', 'Gestion des livres, catégories, auteurs, éditeurs et tarification.'),
  ('order_manager', 'Responsable Commandes', 'Gestion des commandes, statuts, livraisons et clients.'),
  ('inventory_manager', 'Responsable Stock', 'Gestion des quantités en stock et mouvements d''inventaire.'),
  ('support_viewer', 'Support / Lecture seule', 'Consultation des commandes, clients et catalogue sans modification.')
on conflict (slug) do nothing;

insert into public.permissions(slug, description) values
  ('products:read', 'Consulter les livres'),
  ('products:create', 'Ajouter des livres'),
  ('products:update', 'Modifier les livres'),
  ('products:archive', 'Archiver et restaurer des livres'),
  ('pricing:read', 'Consulter les prix et promotions'),
  ('pricing:update', 'Modifier les prix et promotions'),
  ('inventory:read', 'Consulter les stocks et mouvements'),
  ('inventory:adjust', 'Ajuster les quantités en stock'),
  ('orders:read', 'Consulter les commandes'),
  ('orders:update_status', 'Mettre à jour le statut et le suivi des commandes'),
  ('customers:read', 'Consulter les clients'),
  ('analytics:read', 'Consulter les statistiques de ventes'),
  ('shipping:manage', 'Gérer les tarifs et zones de livraison'),
  ('payments:read', 'Consulter les transactions de paiement'),
  ('admins:manage', 'Gérer les administrateurs et leurs rôles'),
  ('settings:manage', 'Gérer les paramètres de la boutique'),
  ('audit:read', 'Consulter le journal d''audit')
on conflict (slug) do nothing;

-- Super admin receives all permissions
insert into public.role_permissions(role_slug, permission_slug)
select 'super_admin', slug from public.permissions
on conflict do nothing;

-- Catalog manager
insert into public.role_permissions(role_slug, permission_slug) values
  ('catalog_manager', 'products:read'),
  ('catalog_manager', 'products:create'),
  ('catalog_manager', 'products:update'),
  ('catalog_manager', 'products:archive'),
  ('catalog_manager', 'pricing:read'),
  ('catalog_manager', 'pricing:update'),
  ('catalog_manager', 'inventory:read'),
  ('catalog_manager', 'analytics:read')
on conflict do nothing;

-- Order manager
insert into public.role_permissions(role_slug, permission_slug) values
  ('order_manager', 'products:read'),
  ('order_manager', 'orders:read'),
  ('order_manager', 'orders:update_status'),
  ('order_manager', 'customers:read'),
  ('order_manager', 'shipping:manage'),
  ('order_manager', 'payments:read'),
  ('order_manager', 'analytics:read')
on conflict do nothing;

-- Inventory manager
insert into public.role_permissions(role_slug, permission_slug) values
  ('inventory_manager', 'products:read'),
  ('inventory_manager', 'inventory:read'),
  ('inventory_manager', 'inventory:adjust'),
  ('inventory_manager', 'orders:read')
on conflict do nothing;

-- Support viewer (read-only)
insert into public.role_permissions(role_slug, permission_slug) values
  ('support_viewer', 'products:read'),
  ('support_viewer', 'pricing:read'),
  ('support_viewer', 'inventory:read'),
  ('support_viewer', 'orders:read'),
  ('support_viewer', 'customers:read')
on conflict do nothing;

-- Enhance existing admin_profiles safely (existing admins default to super_admin)
alter table public.admin_profiles
  add column if not exists role_slug text not null default 'super_admin' references public.roles(slug),
  add column if not exists email text,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.has_permission(p_permission text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_profiles ap
    join public.role_permissions rp on rp.role_slug = ap.role_slug
    where ap.user_id = (select auth.uid())
      and ap.is_active = true
      and rp.permission_slug = p_permission
  );
$$;
revoke all on function public.has_permission(text) from public;
grant execute on function public.has_permission(text) to authenticated;

-- Prevent self-privilege escalation on admin_profiles
create or replace function public.guard_admin_profile_mutation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is not null and v_actor = old.user_id then
    if new.role_slug <> old.role_slug or new.is_active <> old.is_active then
      raise exception 'Administrators cannot modify their own role or active status' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists admin_profiles_self_guard on public.admin_profiles;
create trigger admin_profiles_self_guard
  before update on public.admin_profiles
  for each row execute function public.guard_admin_profile_mutation();

-- ============================================================================
-- 2. IMMUTABLE AUDIT LOGS (Append-only)
-- ============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null check (length(trim(action)) between 2 and 120),
  entity_type text not null check (length(trim(entity_type)) between 2 and 80),
  entity_id text,
  before_json jsonb,
  after_json jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);

-- Enforce immutability even against accidental updates/deletes
create or replace function public.prevent_audit_log_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Audit logs are append-only and cannot be modified or deleted' using errcode = '42501';
end;
$$;
drop trigger if exists audit_logs_immutable on public.audit_logs;
create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- ============================================================================
-- 3. AUTHORS, PUBLISHERS & PRODUCT ARCHIVING (Additive, preserves text cols)
-- ============================================================================
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 180),
  slug text not null unique,
  bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.publishers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 180),
  slug text not null unique,
  website text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists author_id uuid references public.authors(id) on delete set null,
  add column if not exists publisher_id uuid references public.publishers(id) on delete set null,
  add column if not exists archived_at timestamptz;

create index if not exists products_archived_idx on public.products(archived_at) where archived_at is not null;

-- ============================================================================
-- 4. PRICING HISTORY & PROMOTIONS / COUPONS
-- ============================================================================
create table if not exists public.price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  old_price bigint,
  new_price bigint,
  changed_by uuid references auth.users(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists price_history_product_idx on public.price_history(product_id, created_at desc);

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  code text unique,
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value bigint not null check (discount_value > 0),
  min_order_amount bigint not null default 0 check (min_order_amount >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  current_uses integer not null default 0 check (current_uses >= 0),
  applies_to text not null default 'all' check (applies_to in ('all', 'category', 'product')),
  category_id uuid references public.categories(id) on delete set null,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percentage' or discount_value <= 90),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists promotions_active_dates_idx on public.promotions(is_active, starts_at, ends_at);

create table if not exists public.product_promotions (
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  primary key (promotion_id, product_id)
);

-- ============================================================================
-- 5. INVENTORY MOVEMENTS & CONCURRENCY-SAFE ADJUSTMENT RPC
-- ============================================================================
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  delta integer not null check (delta <> 0),
  previous_quantity integer,
  new_quantity integer not null check (new_quantity >= 0),
  reason text not null check (length(trim(reason)) between 2 and 240),
  reference_id text,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inventory_movements_product_idx on public.inventory_movements(product_id, created_at desc);

create or replace function public.adjust_product_inventory(
  p_product_id uuid,
  p_delta integer,
  p_reason text,
  p_actor_user_id uuid default null,
  p_reference_id text default null
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_prev integer;
  v_next integer;
  v_title text;
begin
  if p_delta = 0 then
    raise exception 'Inventory adjustment delta cannot be zero' using errcode = '22023';
  end if;
  if p_reason is null or length(trim(p_reason)) < 2 then
    raise exception 'Inventory adjustment reason is required' using errcode = '22023';
  end if;

  select stock_quantity, title into v_prev, v_title
  from public.products where id = p_product_id for update;

  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  v_next := coalesce(v_prev, 0) + p_delta;
  if v_next < 0 then
    raise exception 'Inventory cannot become negative (current: %, delta: %)', coalesce(v_prev, 0), p_delta using errcode = 'P0001';
  end if;

  update public.products
  set stock_quantity = v_next,
      availability = case when v_next = 0 then 'out_of_stock' else 'available' end
  where id = p_product_id;

  insert into public.inventory_movements(product_id, delta, previous_quantity, new_quantity, reason, reference_id, actor_user_id)
  values (p_product_id, p_delta, v_prev, v_next, trim(p_reason), p_reference_id, p_actor_user_id);

  return jsonb_build_object(
    'productId', p_product_id,
    'previousQuantity', v_prev,
    'newQuantity', v_next,
    'delta', p_delta
  );
end;
$$;
revoke all on function public.adjust_product_inventory(uuid, integer, text, uuid, text) from public, anon, authenticated;
grant execute on function public.adjust_product_inventory(uuid, integer, text, uuid, text) to service_role;

-- ============================================================================
-- 6. SHIPPING RATES, ORDER TRACKING, PAYMENT TRANSACTIONS & STORE SETTINGS
-- ============================================================================
create table if not exists public.shipping_rates (
  wilaya_code text primary key check (length(wilaya_code) between 2 and 3),
  wilaya_name text not null,
  zone text not null default 'national',
  domicile_fee bigint not null check (domicile_fee >= 0),
  stop_desk_fee bigint not null check (stop_desk_fee >= 0),
  estimated_days text not null default '3-5 jours ouvrables',
  provider text not null default 'yalidine',
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists tracking_number text,
  add column if not exists shipping_provider text not null default 'yalidine',
  add column if not exists delivery_mode text not null default 'domicile' check (delivery_mode in ('domicile', 'stop_desk')),
  add column if not exists discount_amount bigint not null default 0 check (discount_amount >= 0),
  add column if not exists coupon_code text;

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null check (provider in ('cash_on_delivery', 'chargily', 'cib', 'edahabia')),
  external_reference text,
  amount bigint not null check (amount >= 0),
  currency char(3) not null default 'DZD',
  status text not null default 'pending' check (status in ('pending', 'authorized', 'paid', 'failed', 'refunded')),
  webhook_idempotency_key text unique,
  metadata_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_transactions_order_idx on public.payment_transactions(order_id);

create table if not exists public.store_settings (
  key text primary key check (key ~ '^[a-z0-9_]+$'),
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.store_settings(key, value) values
  ('store_name', '"Simseem — Librairie Cheikh"'::jsonb),
  ('contact_phone', '"0552 84 67 43"'::jsonb),
  ('contact_email', '"multi-livres@outlook.fr"'::jsonb),
  ('whatsapp_admin_display', '"213552846743"'::jsonb),
  ('announcement_banner', '"Livraison partout en Algérie · Paiement à la livraison"'::jsonb),
  ('delivery_policy', '"Paiement en espèces à la livraison via Yalidine (domicile ou stop-desk). Échange possible sous 24h."'::jsonb),
  ('default_shipping_provider', '"yalidine"'::jsonb),
  ('promotions_enabled', 'true'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- 7. ENHANCED ANALYTICS RPC
-- ============================================================================
create or replace function public.admin_analytics_summary(p_days integer default 30)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
begin
  return jsonb_build_object(
    'totalOrders', (select count(*) from public.orders),
    'pendingOrders', (select count(*) from public.orders where status = 'pending'),
    'completedOrders', (select count(*) from public.orders where status = 'delivered'),
    'cancelledOrders', (select count(*) from public.orders where status = 'cancelled'),
    'totalRevenue', (select coalesce(sum(total), 0) from public.orders where status <> 'cancelled'),
    'totalProducts', (select count(*) from public.products where archived_at is null),
    'lowStockProducts', (select count(*) from public.products where archived_at is null and is_active and coalesce(stock_quantity, 0) <= 5),
    'totalCustomers', (select count(*) from public.customers),
    'topSellingBooks', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select oi.product_id, oi.product_title_snapshot as title,
          sum(oi.quantity)::integer as units_sold,
          sum(oi.line_total)::bigint as revenue
        from public.order_items oi
        join public.orders o on o.id = oi.order_id
        where o.status <> 'cancelled'
        group by oi.product_id, oi.product_title_snapshot
        order by units_sold desc
        limit 8
      ) t
    ), '[]'::jsonb),
    'salesTrend', coalesce((
      select jsonb_agg(row_to_json(d)) from (
        select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day,
          count(*)::integer as orders,
          coalesce(sum(total), 0)::bigint as revenue
        from public.orders
        where status <> 'cancelled' and created_at >= now() - make_interval(days => v_days)
        group by 1
        order by 1 asc
      ) d
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_analytics_summary(integer) from public, anon, authenticated;
grant execute on function public.admin_analytics_summary(integer) to service_role;

-- ============================================================================
-- 8. ROW LEVEL SECURITY FOR NEW TABLES
-- ============================================================================
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.authors enable row level security;
alter table public.publishers enable row level security;
alter table public.price_history enable row level security;
alter table public.promotions enable row level security;
alter table public.product_promotions enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.shipping_rates enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.store_settings enable row level security;

create policy "Public reads active shipping rates" on public.shipping_rates
  for select to anon, authenticated using (is_active or (select public.is_admin()));
create policy "Public reads authors" on public.authors
  for select to anon, authenticated using (true);
create policy "Public reads publishers" on public.publishers
  for select to anon, authenticated using (true);
create policy "Admins read RBAC metadata" on public.roles
  for select to authenticated using ((select public.is_admin()));
create policy "Admins read permissions metadata" on public.permissions
  for select to authenticated using ((select public.is_admin()));
create policy "Admins read role permissions" on public.role_permissions
  for select to authenticated using ((select public.is_admin()));
create policy "Auditors read audit logs" on public.audit_logs
  for select to authenticated using ((select public.has_permission('audit:read')));
create policy "Admins read price history" on public.price_history
  for select to authenticated using ((select public.has_permission('pricing:read')));
create policy "Admins read promotions" on public.promotions
  for select to authenticated using ((select public.has_permission('pricing:read')));
create policy "Admins read inventory movements" on public.inventory_movements
  for select to authenticated using ((select public.has_permission('inventory:read')));
create policy "Admins read payment transactions" on public.payment_transactions
  for select to authenticated using ((select public.has_permission('payments:read')));
create policy "Admins read store settings" on public.store_settings
  for select to authenticated using ((select public.is_admin()));

grant select on public.shipping_rates, public.authors, public.publishers to anon, authenticated;
grant select on public.roles, public.permissions, public.role_permissions, public.audit_logs,
  public.price_history, public.promotions, public.inventory_movements, public.payment_transactions,
  public.store_settings to authenticated;
grant all on public.roles, public.permissions, public.role_permissions, public.audit_logs,
  public.authors, public.publishers, public.price_history, public.promotions, public.product_promotions,
  public.inventory_movements, public.shipping_rates, public.payment_transactions, public.store_settings
  to service_role;
