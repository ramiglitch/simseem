-- Additive migration: Normalized Algerian 69-Wilaya administrative & postal schema
-- with full provenance tracking, many-to-many locality-to-postal-code support,
-- and non-destructive address verification metadata on orders.

create table if not exists public.dataset_sources (
  source_id text primary key,
  source_name text not null,
  source_url text not null,
  source_type text not null check (source_type in ('official_government', 'official_postal', 'secondary_corroboration')),
  retrieved_at timestamptz not null default now(),
  source_published_at date,
  licensing text,
  coverage text,
  known_limitations text
);

create table if not exists public.data_import_runs (
  id uuid primary key default gen_random_uuid(),
  source_id text references public.dataset_sources(source_id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  summary_json jsonb
);

create table if not exists public.wilayas (
  code char(2) primary key check (code ~ '^\d{2}$'),
  name_fr text not null unique,
  name_ar text not null,
  parent_wilaya_code char(2) references public.wilayas(code) on delete set null,
  verification_status text not null default 'verified_official'
    check (verification_status in ('verified_official', 'verified_secondary', 'needs_review', 'unknown')),
  source_id text references public.dataset_sources(source_id) on delete set null,
  verified_at timestamptz,
  reviewer_notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.communes (
  id text primary key,
  wilaya_code char(2) not null references public.wilayas(code) on delete restrict,
  name_fr text not null,
  name_ar text,
  normalized_name text not null,
  verification_status text not null default 'needs_review'
    check (verification_status in ('verified_official', 'verified_secondary', 'needs_review', 'unknown')),
  source_id text references public.dataset_sources(source_id) on delete set null,
  verified_at timestamptz,
  reviewer_notes text,
  unique (wilaya_code, normalized_name)
);
create index if not exists communes_wilaya_idx on public.communes(wilaya_code);

create table if not exists public.localities (
  id text primary key,
  commune_id text not null references public.communes(id) on delete cascade,
  name_fr text not null,
  name_ar text,
  created_at timestamptz not null default now()
);
create index if not exists localities_commune_idx on public.localities(commune_id);

-- Postal codes are strictly 5-character strings preserving leading zeros (e.g. '01000', '06000').
create table if not exists public.postal_codes (
  code char(5) primary key check (code ~ '^\d{5}$'),
  wilaya_code char(2) not null references public.wilayas(code) on delete restrict,
  verification_status text not null default 'needs_review'
    check (verification_status in ('verified_official', 'verified_secondary', 'needs_review', 'unknown')),
  source_id text references public.dataset_sources(source_id) on delete set null,
  verified_at timestamptz,
  notes text
);
create index if not exists postal_codes_wilaya_idx on public.postal_codes(wilaya_code);

-- Many-to-many mapping: a locality/commune can have multiple postal codes and vice versa.
create table if not exists public.locality_postal_codes (
  locality_id text not null references public.localities(id) on delete cascade,
  postal_code char(5) not null references public.postal_codes(code) on delete cascade,
  verification_status text not null default 'needs_review'
    check (verification_status in ('verified_official', 'verified_secondary', 'needs_review', 'unknown')),
  source_id text references public.dataset_sources(source_id) on delete set null,
  primary key (locality_id, postal_code)
);

-- Preserve postal provenance on orders without breaking existing checkout RPC
alter table public.orders
  add column if not exists wilaya_code char(2),
  add column if not exists locality_snapshot text,
  add column if not exists postal_code text check (postal_code is null or postal_code ~ '^\d{5}$'),
  add column if not exists postal_code_source text
    check (postal_code_source is null or postal_code_source in ('verified_autofill', 'verified_selected', 'customer_manual'));

-- RLS: public read-only for administrative lookup; admin/service writes only
alter table public.dataset_sources enable row level security;
alter table public.data_import_runs enable row level security;
alter table public.wilayas enable row level security;
alter table public.communes enable row level security;
alter table public.localities enable row level security;
alter table public.postal_codes enable row level security;
alter table public.locality_postal_codes enable row level security;

create policy "Public reads wilayas" on public.wilayas for select to anon, authenticated using (true);
create policy "Public reads communes" on public.communes for select to anon, authenticated using (true);
create policy "Public reads localities" on public.localities for select to anon, authenticated using (true);
create policy "Public reads postal codes" on public.postal_codes for select to anon, authenticated using (true);
create policy "Public reads locality postal mappings" on public.locality_postal_codes for select to anon, authenticated using (true);

grant select on public.wilayas, public.communes, public.localities, public.postal_codes, public.locality_postal_codes to anon, authenticated;
grant all on public.dataset_sources, public.data_import_runs, public.wilayas, public.communes, public.localities, public.postal_codes, public.locality_postal_codes to service_role;
