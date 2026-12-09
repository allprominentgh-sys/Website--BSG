-- Direct Sales products are company-owned, not seller-owned.
-- Existing marketplace records retain owner_type = 'marketplace'.
alter table public.listings
  add column if not exists owner_type text not null default 'marketplace',
  add column if not exists specifications text,
  add column if not exists stock_quantity integer,
  add column if not exists delivery_available boolean not null default false;

alter table public.listings
  drop constraint if exists listings_owner_type_check;

alter table public.listings
  add constraint listings_owner_type_check
  check (owner_type in ('marketplace', 'company'));

alter table public.listings
  drop constraint if exists listings_stock_quantity_check;

alter table public.listings
  add constraint listings_stock_quantity_check
  check (stock_quantity is null or stock_quantity >= 0);

create index if not exists listings_owner_type_status_idx
  on public.listings (owner_type, status);
