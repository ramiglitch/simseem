create extension if not exists pgcrypto;

create type public.order_status as enum (
  'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 240),
  author text,
  description text,
  image_url text,
  price bigint not null check (price between 0 and 1000000000),
  stock integer not null default 0 check (stock >= 0),
  sku text unique,
  is_featured boolean not null default false,
  is_new boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_active_idx on public.products(category_id, is_active);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 2 and 160),
  phone text not null unique check (length(phone) between 8 and 24),
  delivery_address text not null check (length(trim(delivery_address)) between 8 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence public.order_number_seq;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default (
    'SS-' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0')
  ),
  customer_id uuid not null references public.customers(id) on delete restrict,
  customer_name text not null,
  customer_phone text not null,
  delivery_address text not null,
  status public.order_status not null default 'pending',
  subtotal bigint not null check (subtotal >= 0),
  currency char(3) not null default 'DZD' check (currency = 'DZD'),
  idempotency_key uuid not null unique,
  request_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_created_at_idx on public.orders(created_at desc);
create index orders_status_created_at_idx on public.orders(status, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_title text not null,
  quantity integer not null check (quantity between 1 and 100),
  unit_price bigint not null check (unit_price >= 0),
  line_total bigint generated always as (quantity::bigint * unit_price) stored,
  created_at timestamptz not null default now(),
  unique(order_id, product_id)
);
create index order_items_order_idx on public.order_items(order_id);

create table public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.order_notification_logs (
  order_id uuid primary key references public.orders(id) on delete cascade,
  status text not null check (status in ('pending', 'sent', 'failed')) default 'pending',
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.checkout_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);
create index checkout_rate_limits_window_idx on public.checkout_rate_limits(window_started_at);

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_profiles
    where user_id = (select auth.uid()) and is_active
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger categories_touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

create or replace function public.guard_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = old.status then return new; end if;
  if not public.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  if not (
    (old.status = 'pending' and new.status in ('confirmed', 'cancelled')) or
    (old.status = 'confirmed' and new.status in ('processing', 'cancelled')) or
    (old.status = 'processing' and new.status in ('shipped', 'cancelled')) or
    (old.status = 'shipped' and new.status = 'delivered')
  ) then raise exception 'Invalid order status transition' using errcode = '22023'; end if;
  if new.status = 'cancelled' then
    update public.products p set stock = p.stock + oi.quantity
    from public.order_items oi where oi.order_id = old.id and p.id = oi.product_id;
  end if;
  return new;
end;
$$;
create trigger orders_status_guard before update of status on public.orders for each row execute function public.guard_order_status();

create or replace function public.consume_checkout_rate_limit(p_bucket text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_count integer;
begin
  delete from public.checkout_rate_limits where window_started_at < now() - interval '1 day';
  insert into public.checkout_rate_limits(bucket_key, window_started_at, request_count)
  values (p_bucket, now(), 1)
  on conflict (bucket_key) do update
  set window_started_at = case when public.checkout_rate_limits.window_started_at < now() - interval '15 minutes' then now() else public.checkout_rate_limits.window_started_at end,
      request_count = case when public.checkout_rate_limits.window_started_at < now() - interval '15 minutes' then 1 else public.checkout_rate_limits.request_count + 1 end
  returning request_count into current_count;
  return current_count <= 8;
end;
$$;
revoke all on function public.consume_checkout_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_checkout_rate_limit(text) to service_role;

create or replace function public.create_checkout_order(
  p_idempotency_key uuid,
  p_request_hash text,
  p_full_name text,
  p_phone text,
  p_delivery_address text,
  p_items jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  existing public.orders%rowtype;
  customer_id uuid;
  order_id uuid;
  item jsonb;
  product_row public.products%rowtype;
  item_count integer := 0;
  subtotal bigint := 0;
  result_number text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if existing.request_hash <> p_request_hash then raise exception 'Idempotency key conflict' using errcode = '22023'; end if;
    return jsonb_build_object('id', existing.id, 'orderNumber', existing.order_number, 'status', existing.status, 'total', existing.subtotal, 'duplicate', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Invalid order items' using errcode = '22023';
  end if;
  insert into public.customers(full_name, phone, delivery_address)
  values (trim(p_full_name), trim(p_phone), trim(p_delivery_address))
  on conflict (phone) do update set full_name = excluded.full_name, delivery_address = excluded.delivery_address
  returning id into customer_id;

  -- Lock each inventory row in stable ID order before checking and decrementing stock.
  for item in select value from jsonb_array_elements(p_items) order by value->>'productId' loop
    item_count := item_count + 1;
    if (item->>'quantity') !~ '^[0-9]+$' or (item->>'quantity')::integer not between 1 and 100 then
      raise exception 'Invalid quantity' using errcode = '22023';
    end if;
    select * into product_row from public.products
    where id = (item->>'productId')::uuid and is_active
    for update;
    if not found then raise exception 'Product is unavailable' using errcode = 'P0002'; end if;
    if product_row.stock < (item->>'quantity')::integer then raise exception 'Insufficient stock for %', product_row.title using errcode = 'P0001'; end if;
    subtotal := subtotal + product_row.price * (item->>'quantity')::integer;
  end loop;
  if item_count <> (select count(distinct value->>'productId') from jsonb_array_elements(p_items)) then
    raise exception 'Duplicate products are not allowed' using errcode = '22023';
  end if;

  insert into public.orders(customer_id, customer_name, customer_phone, delivery_address, subtotal, idempotency_key, request_hash)
  values (customer_id, trim(p_full_name), trim(p_phone), trim(p_delivery_address), subtotal, p_idempotency_key, p_request_hash)
  returning id, order_number into order_id, result_number;

  for item in select value from jsonb_array_elements(p_items) order by value->>'productId' loop
    select * into product_row from public.products where id = (item->>'productId')::uuid for update;
    update public.products set stock = stock - (item->>'quantity')::integer where id = product_row.id;
    insert into public.order_items(order_id, product_id, product_title, quantity, unit_price)
    values (order_id, product_row.id, product_row.title, (item->>'quantity')::integer, product_row.price);
  end loop;
  insert into public.order_notification_logs(order_id) values (order_id);
  return jsonb_build_object('id', order_id, 'orderNumber', result_number, 'status', 'pending', 'total', subtotal, 'duplicate', false);
end;
$$;
revoke all on function public.create_checkout_order(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_checkout_order(uuid, text, text, text, text, jsonb) to service_role;

alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.admin_profiles enable row level security;
alter table public.order_notification_logs enable row level security;
alter table public.checkout_rate_limits enable row level security;

create policy "Public reads active categories" on public.categories for select to anon, authenticated using (is_active or (select public.is_admin()));
create policy "Admins manage categories" on public.categories for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Public reads active products" on public.products for select to anon, authenticated using (is_active or (select public.is_admin()));
create policy "Admins manage products" on public.products for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins read customers" on public.customers for select to authenticated using ((select public.is_admin()));
create policy "Admins read orders" on public.orders for select to authenticated using ((select public.is_admin()));
create policy "Admins update orders" on public.orders for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins read order items" on public.order_items for select to authenticated using ((select public.is_admin()));
create policy "Admins read admin profiles" on public.admin_profiles for select to authenticated using ((select public.is_admin()) or user_id = (select auth.uid()));
create policy "Admins read notification logs" on public.order_notification_logs for select to authenticated using ((select public.is_admin()));

grant select on public.categories, public.products to anon, authenticated;
grant select on public.orders, public.order_items, public.customers, public.admin_profiles, public.order_notification_logs to authenticated;
grant update(status) on public.orders to authenticated;
grant insert, update, delete on public.categories, public.products to authenticated;
grant usage, select on sequence public.order_number_seq to service_role;

-- Restrict privileged routines and objects to the backend service role.
revoke all on public.customers, public.orders, public.order_items, public.order_notification_logs, public.checkout_rate_limits from anon, authenticated;
grant select on public.customers, public.orders, public.order_items, public.order_notification_logs to authenticated;
grant update(status) on public.orders to authenticated;
grant all on public.customers, public.orders, public.order_items, public.order_notification_logs, public.checkout_rate_limits to service_role;

create or replace function public.admin_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', (select count(*) from public.orders),
    'pending', (select count(*) from public.orders where status = 'pending'),
    'revenue', (select coalesce(sum(subtotal), 0) from public.orders where status <> 'cancelled'),
    'products', (select count(*) from public.products),
    'lowStock', (select count(*) from public.products where stock <= 5 and is_active),
    'customers', (select count(*) from public.customers)
  );
end;
$$;
revoke all on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated;
