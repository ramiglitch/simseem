-- Add Dashboard-facing publication/image fields while preserving existing rows.
alter table public.categories add column image_url text;

alter table public.products
  add column is_published boolean,
  add column is_demo boolean not null default false;
update public.products set is_published = is_active where is_published is null;
alter table public.products alter column is_published set default true;
alter table public.products alter column is_published set not null;

alter table public.order_items add column author text;
update public.order_items
set author = product_author_snapshot
where author is null and product_author_snapshot is not null;

create or replace function public.sync_order_item_author_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.author := coalesce(new.author, new.product_author_snapshot);
  new.product_author_snapshot := coalesce(new.product_author_snapshot, new.author);
  return new;
end;
$$;
create trigger order_items_author_snapshot_sync
  before insert on public.order_items
  for each row execute function public.sync_order_item_author_snapshot();

create index products_publication_idx
  on public.products(is_published, is_active, created_at desc);
create index products_category_publication_idx
  on public.products(category_id, is_published, is_active, created_at desc);

alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Public reads active products" on public.products;
create policy "Public reads published products" on public.products
  for select to anon, authenticated
  using ((is_active and is_published) or (select public.is_admin()));

-- A second guard prevents seeded demo products or unpublished books from being
-- purchased even if stock/availability are edited accidentally in Table Editor.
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
      and not p.is_demo
      and p.availability = 'available'
  ) then
    raise exception 'Product is unavailable' using errcode = 'P0002';
  end if;
  return new;
end;
$$;
create trigger order_items_sellable_product_guard
  before insert or update of product_id on public.order_items
  for each row execute function public.guard_order_item_product();

-- Keep the existing public bucket contract and narrow uploads to real cover types.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('book-covers', 'book-covers', true, 10485760,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public reads book covers" on storage.objects;
create policy "Public reads book covers" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'book-covers');
drop policy if exists "Administrators manage book covers" on storage.objects;
create policy "Administrators manage book covers" on storage.objects
  for all to authenticated
  using (bucket_id = 'book-covers' and (select public.is_admin()))
  with check (bucket_id = 'book-covers' and (select public.is_admin()));

grant select on public.categories, public.products to anon, authenticated;
