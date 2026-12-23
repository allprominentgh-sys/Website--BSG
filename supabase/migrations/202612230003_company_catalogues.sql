-- Company catalogue foundation.
-- Keeps company catalogue products separate from individual marketplace listings.
create table if not exists public.company_profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  company_name text not null,
  registration_number text,
  company_address text,
  company_phone text,
  company_email text,
  company_description text,
  logo_path text,
  certificate_path text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'under_review', 'verified', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.company_catalogues (
  id bigint generated always as identity primary key,
  company_profile_id bigint not null unique references public.company_profiles(id) on delete cascade,
  catalogue_name text not null,
  description text,
  slug text not null unique,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.company_catalogue_products (
  id bigint generated always as identity primary key,
  catalogue_id bigint not null references public.company_catalogues(id) on delete cascade,
  title text not null,
  description text,
  category text,
  sku text,
  price numeric(14,2),
  currency_code text not null default 'GHS',
  stock_quantity integer,
  image_urls text[] not null default '{}',
  specifications jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_catalogue_products_price_check
    check (price is null or price >= 0),
  constraint company_catalogue_products_stock_check
    check (stock_quantity is null or stock_quantity >= 0)
);

create index if not exists company_catalogue_products_catalogue_status_idx
  on public.company_catalogue_products (catalogue_id, status);

alter table public.company_profiles enable row level security;
alter table public.company_catalogues enable row level security;
alter table public.company_catalogue_products enable row level security;

drop policy if exists "company profile owner manages profile" on public.company_profiles;
create policy "company profile owner manages profile"
  on public.company_profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "company catalogue owner manages catalogue" on public.company_catalogues;
create policy "company catalogue owner manages catalogue"
  on public.company_catalogues for all to authenticated
  using (
    exists (
      select 1 from public.company_profiles cp
      where cp.id = company_profile_id and cp.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.company_profiles cp
      where cp.id = company_profile_id and cp.user_id = auth.uid()
    )
  );

drop policy if exists "public reads published company catalogues" on public.company_catalogues;
create policy "public reads published company catalogues"
  on public.company_catalogues for select
  using (status = 'published');

drop policy if exists "company catalogue products owner manages products" on public.company_catalogue_products;
create policy "company catalogue products owner manages products"
  on public.company_catalogue_products for all to authenticated
  using (
    exists (
      select 1
      from public.company_catalogues cc
      join public.company_profiles cp on cp.id = cc.company_profile_id
      where cc.id = catalogue_id and cp.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.company_catalogues cc
      join public.company_profiles cp on cp.id = cc.company_profile_id
      where cc.id = catalogue_id and cp.user_id = auth.uid()
    )
  );

drop policy if exists "public reads published company catalogue products" on public.company_catalogue_products;
create policy "public reads published company catalogue products"
  on public.company_catalogue_products for select
  using (
    status = 'published'
    and exists (
      select 1 from public.company_catalogues cc
      where cc.id = catalogue_id and cc.status = 'published'
    )
  );
