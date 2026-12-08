-- Extend the existing store schema without replacing its tables or order history.
-- Legacy image_url and stock column names are renamed so the Supabase Dashboard
-- has one unambiguous cover and inventory field to manage.

alter table public.products rename column image_url to cover_image_url;
alter table public.products rename column stock to stock_quantity;

alter table public.products
  add column slug text,
  add column cover_storage_path text,
  add column isbn text,
  add column publication_date date,
  add column page_count integer check (page_count is null or page_count > 0),
  add column publisher text,
  add column source_url text,
  add column availability text not null default 'available'
    check (availability in ('available', 'out_of_stock', 'unavailable', 'preorder'));
alter table public.products alter column price drop not null;
alter table public.products alter column stock_quantity drop not null;
alter table public.products alter column stock_quantity drop default;

-- Preserve existing records while assigning stable slugs. Append a short ID only
-- when two existing titles normalize to the same slug.
with normalized as (
  select id,
    trim(both '-' from regexp_replace(
      regexp_replace(translate(lower(title), 'áàâäãåéèêëíìîïóòôöõúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy'), '[^a-z0-9]+', '-', 'g'),
      '(^-|-$)', '', 'g'
    )) as base_slug
  from public.products
)
update public.products p
set slug = case
  when (select count(*) from normalized n where n.base_slug = normalized.base_slug) = 1
    then coalesce(nullif(normalized.base_slug, ''), 'book-' || right(p.id::text, 8))
  else coalesce(nullif(normalized.base_slug, ''), 'book') || '-' || right(p.id::text, 8)
end
from normalized
where normalized.id = p.id;

alter table public.products alter column slug set not null;
create unique index products_slug_key on public.products(slug);
create unique index products_isbn_key on public.products(isbn) where isbn is not null;
create unique index products_source_url_key on public.products(source_url) where source_url is not null;
create index products_published_created_idx on public.products(is_active, created_at desc);
create index products_search_idx on public.products using gin (
  to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(author, ''))
);

create or replace function public.assign_product_slug()
returns trigger language plpgsql set search_path = '' as $$
declare candidate text;
begin
  candidate := trim(both '-' from regexp_replace(
    regexp_replace(translate(lower(new.title), 'áàâäãåéèêëíìîïóòôöõúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy'), '[^a-z0-9]+', '-', 'g'),
    '(^-|-$)', '', 'g'
  ));
  candidate := coalesce(nullif(candidate, ''), 'book');
  if new.slug is null or trim(new.slug) = '' then
    if exists(select 1 from public.products p where p.slug = candidate and p.id <> new.id) then
      candidate := candidate || '-' || right(coalesce(new.id, gen_random_uuid())::text, 8);
    end if;
    new.slug := candidate;
  end if;
  return new;
end;
$$;
create trigger products_assign_slug before insert or update of title on public.products
  for each row execute function public.assign_product_slug();

create or replace function public.assign_category_slug()
returns trigger language plpgsql set search_path = '' as $$
declare candidate text;
begin
  candidate := trim(both '-' from regexp_replace(
    regexp_replace(translate(lower(new.name), 'áàâäãåéèêëíìîïóòôöõúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy'), '[^a-z0-9]+', '-', 'g'),
    '(^-|-$)', '', 'g'
  ));
  candidate := coalesce(nullif(candidate, ''), 'category');
  if new.slug is null or trim(new.slug) = '' then
    if exists(select 1 from public.categories c where c.slug = candidate and c.id <> new.id) then
      candidate := candidate || '-' || right(coalesce(new.id, gen_random_uuid())::text, 8);
    end if;
    new.slug := candidate;
  end if;
  return new;
end;
$$;
create trigger categories_assign_slug before insert or update of name on public.categories
  for each row execute function public.assign_category_slug();

alter table public.categories
  add column display_order integer not null default 0;
create index categories_active_order_idx on public.categories(is_active, display_order, name);

alter table public.customers
  add column wilaya text,
  add column commune text;

alter table public.orders
  add column payment_method text not null default 'cash_on_delivery'
    check (payment_method = 'cash_on_delivery'),
  add column delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  add column total bigint not null default 0 check (total >= 0),
  add column notes text,
  add column notification_status text not null default 'pending'
    check (notification_status in ('pending', 'sent', 'failed')),
  add column wilaya_snapshot text,
  add column commune_snapshot text;

update public.orders set total = subtotal + delivery_fee;

alter table public.order_items
  add column product_title_snapshot text,
  add column product_author_snapshot text;
update public.order_items oi
set product_title_snapshot = oi.product_title,
    product_author_snapshot = p.author
from public.products p
where p.id = oi.product_id;
alter table public.order_items
  alter column product_title_snapshot set not null;

-- A deleted product must not erase or block the historical order snapshot.
alter table public.order_items drop constraint order_items_product_id_fkey;
alter table public.order_items add constraint order_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;
alter table public.order_items alter column product_id drop not null;

alter table public.order_notification_logs
  add column notification_type text not null default 'whatsapp';
create index order_notification_logs_retry_idx
  on public.order_notification_logs(status, updated_at)
  where status in ('pending', 'failed');

create or replace function public.sync_order_notification_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set notification_status = new.status
  where id = new.order_id;
  return new;
end;
$$;
create trigger order_notification_status_sync after insert or update of status
  on public.order_notification_logs for each row
  execute function public.sync_order_notification_status();

-- Keep old orders consistent when statuses are changed in Supabase Dashboard.
create or replace function public.guard_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_request_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(auth.role(), ''),
    nullif(current_setting('role', true), 'none'),
    ''
  );
begin
  if new.status = old.status then return new; end if;
  -- Dashboard SQL and service-role operations remain usable; browser roles have
  -- no direct order-status update grant, and authenticated admins still use RLS.
  if v_request_role not in ('postgres', 'supabase_admin', 'service_role')
    and not (session_user in ('postgres', 'supabase_admin') and v_request_role = '') then
    if not public.is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
    if not (
      (old.status = 'pending' and new.status in ('confirmed', 'cancelled')) or
      (old.status = 'confirmed' and new.status in ('processing', 'cancelled')) or
      (old.status = 'processing' and new.status in ('shipped', 'cancelled')) or
      (old.status = 'shipped' and new.status = 'delivered')
    ) then raise exception 'Invalid order status transition' using errcode = '22023'; end if;
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.products p set stock_quantity = coalesce(p.stock_quantity, 0) + oi.quantity
    from public.order_items oi where oi.order_id = old.id and p.id = oi.product_id;
  end if;
  return new;
end;
$$;

-- Replace checkout with an expanded atomic routine. All current prices, stock,
-- totals and item snapshots are read and written while inventory rows are locked.
drop function public.create_checkout_order(uuid, text, text, text, text, jsonb);
create function public.create_checkout_order(
  p_idempotency_key uuid,
  p_request_hash text,
  p_full_name text,
  p_phone text,
  p_wilaya text,
  p_commune text,
  p_delivery_address text,
  p_notes text,
  p_items jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  existing public.orders%rowtype;
  v_customer_id uuid;
  v_order_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_item_count integer := 0;
  v_subtotal bigint := 0;
  v_order_number text;
  v_delivery_fee bigint := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if existing.request_hash <> p_request_hash then raise exception 'Idempotency key conflict' using errcode = '22023'; end if;
    return jsonb_build_object('id', existing.id, 'orderNumber', existing.order_number,
      'status', existing.status, 'total', existing.total, 'duplicate', true);
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Invalid order items' using errcode = '22023';
  end if;

  insert into public.customers(full_name, phone, wilaya, commune, delivery_address)
  values (trim(p_full_name), trim(p_phone), trim(p_wilaya), trim(p_commune), trim(p_delivery_address))
  on conflict (phone) do update set full_name = excluded.full_name,
    wilaya = excluded.wilaya, commune = excluded.commune,
    delivery_address = excluded.delivery_address
  returning id into v_customer_id;

  for v_item in select value from jsonb_array_elements(p_items) order by value->>'productId' loop
    v_item_count := v_item_count + 1;
    if (v_item->>'quantity') !~ '^[0-9]+$' or (v_item->>'quantity')::integer not between 1 and 100 then
      raise exception 'Invalid quantity' using errcode = '22023';
    end if;
    select * into v_product from public.products
    where id = (v_item->>'productId')::uuid and is_active and availability = 'available'
    for update;
    if not found then raise exception 'Product is unavailable' using errcode = 'P0002'; end if;
    if v_product.price is null then raise exception 'Product price is unavailable' using errcode = '22023'; end if;
    if v_product.stock_quantity is null or v_product.stock_quantity < (v_item->>'quantity')::integer then
      raise exception 'Insufficient stock for %', v_product.title using errcode = 'P0001';
    end if;
    v_subtotal := v_subtotal + v_product.price * (v_item->>'quantity')::integer;
  end loop;
  if v_item_count <> (select count(distinct value->>'productId') from jsonb_array_elements(p_items)) then
    raise exception 'Duplicate products are not allowed' using errcode = '22023';
  end if;

  insert into public.orders(customer_id, customer_name, customer_phone, delivery_address,
    wilaya_snapshot, commune_snapshot, status, payment_method, subtotal, delivery_fee,
    total, notes, idempotency_key, request_hash)
  values (v_customer_id, trim(p_full_name), trim(p_phone), trim(p_delivery_address),
    trim(p_wilaya), trim(p_commune), 'pending', 'cash_on_delivery', v_subtotal,
    v_delivery_fee, v_subtotal + v_delivery_fee, nullif(trim(p_notes), ''),
    p_idempotency_key, p_request_hash)
  returning id, order_number into v_order_id, v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) order by value->>'productId' loop
    select * into v_product from public.products where id = (v_item->>'productId')::uuid for update;
    update public.products set stock_quantity = stock_quantity - (v_item->>'quantity')::integer
    where id = v_product.id;
    insert into public.order_items(order_id, product_id, product_title, product_title_snapshot,
      product_author_snapshot, quantity, unit_price)
    values (v_order_id, v_product.id, v_product.title, v_product.title, v_product.author,
      (v_item->>'quantity')::integer, v_product.price);
  end loop;
  insert into public.order_notification_logs(order_id) values (v_order_id);
  return jsonb_build_object('id', v_order_id, 'orderNumber', v_order_number,
    'status', 'pending', 'total', v_subtotal + v_delivery_fee, 'duplicate', false);
end;
$$;
revoke all on function public.create_checkout_order(uuid, text, text, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_checkout_order(uuid, text, text, text, text, text, text, text, jsonb)
  to service_role;

-- Product and category edits are managed in Supabase. Only publicly visible
-- products/categories are readable by visitors; customer/order data stays private.
drop policy if exists "Public reads active categories" on public.categories;
create policy "Public reads active categories" on public.categories
  for select to anon, authenticated using (is_active or (select public.is_admin()));
drop policy if exists "Public reads active products" on public.products;
create policy "Public reads active products" on public.products
  for select to anon, authenticated using (is_active or (select public.is_admin()));
-- The predicate is also evaluated for anonymous selects; this boolean-only
-- security-definer helper returns false when auth.uid() is null.
grant execute on function public.is_admin() to anon;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('book-covers', 'book-covers', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public reads book covers" on storage.objects;
create policy "Public reads book covers" on storage.objects for select to anon, authenticated
  using (bucket_id = 'book-covers');
drop policy if exists "Administrators manage book covers" on storage.objects;
create policy "Administrators manage book covers" on storage.objects for all to authenticated
  using (bucket_id = 'book-covers' and (select public.is_admin()))
  with check (bucket_id = 'book-covers' and (select public.is_admin()));
grant select on public.categories, public.products to anon, authenticated;
