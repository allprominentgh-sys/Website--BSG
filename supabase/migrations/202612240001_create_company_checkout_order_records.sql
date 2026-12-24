create table if not exists public.bsg_company_checkout_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  buyer_id uuid not null references auth.users(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  listing_id bigint not null references public.listings(id) on delete restrict,
  product_title text not null,
  quantity integer not null check (quantity between 1 and 1000),
  unit_price numeric(14,2) not null check (unit_price > 0),
  subtotal numeric(14,2) not null check (subtotal > 0),
  delivery_fee numeric(14,2) not null check (delivery_fee >= 0),
  total_amount numeric(14,2) not null check (total_amount > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  delivery_address text not null,
  delivery_region text not null,
  delivery_city text not null,
  delivery_landmark text,
  delivery_rate_region text not null,
  delivery_rate_city text not null,
  payment_reference text unique,
  payment_status text not null default 'PENDING'
    check (payment_status in ('PENDING','PAID','FAILED','ABANDONED','REFUNDED')),
  order_status text not null default 'AWAITING_PAYMENT'
    check (order_status in ('AWAITING_PAYMENT','PROCESSING','CONFIRMED','DISPATCHED','DELIVERED','CANCELLED')),
  paystack_access_code text,
  paystack_authorization_url text,
  payment_verified_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bsg_company_checkout_orders_buyer_created_idx
  on public.bsg_company_checkout_orders (buyer_id, created_at desc);
create index if not exists bsg_company_checkout_orders_seller_created_idx
  on public.bsg_company_checkout_orders (seller_id, created_at desc);
create index if not exists bsg_company_checkout_orders_payment_status_idx
  on public.bsg_company_checkout_orders (payment_status, expires_at);

alter table public.bsg_company_checkout_orders enable row level security;
revoke all on public.bsg_company_checkout_orders from public, anon, authenticated;
