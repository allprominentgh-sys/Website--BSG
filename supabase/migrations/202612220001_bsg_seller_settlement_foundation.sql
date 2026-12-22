-- BSG marketplace settlement foundation.
-- Additive only: preserves existing checkout orders, items, and legacy order tables.
-- Historical rows are intentionally not backfilled because listing ownership may have changed.

alter table public.bsg_checkout_order_items
  add column if not exists seller_id uuid,
  add column if not exists owner_type_snapshot text;

alter table public.bsg_checkout_order_items
  drop constraint if exists bsg_checkout_order_items_owner_type_snapshot_check;

alter table public.bsg_checkout_order_items
  add constraint bsg_checkout_order_items_owner_type_snapshot_check
  check (
    owner_type_snapshot is null
    or owner_type_snapshot in ('marketplace', 'company')
  );

create table if not exists public.bsg_seller_settlements (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.bsg_checkout_orders(id) on delete restrict,
  order_item_id uuid not null unique references public.bsg_checkout_order_items(id) on delete restrict,
  seller_id uuid not null,
  currency_code text not null default 'GHS' check (currency_code = 'GHS'),
  gross_item_amount numeric(12,2) not null check (gross_item_amount >= 0),
  commission_rate_percent numeric(5,2) not null default 2.15
    check (commission_rate_percent = 2.15),
  commission_amount numeric(12,2) not null check (commission_amount >= 0),
  seller_net_amount numeric(12,2) not null check (seller_net_amount >= 0),
  paystack_fee_amount numeric(12,2),
  paystack_fee_bearer text not null default 'BSG'
    check (paystack_fee_bearer = 'BSG'),
  settlement_status text not null default 'PENDING_DELIVERY'
    check (settlement_status in (
      'PENDING_DELIVERY',
      'SETTLEMENT_PENDING',
      'READY_FOR_PAYOUT',
      'PAID_OUT',
      'ON_HOLD'
    )),
  delivered_at timestamptz,
  settlement_eligible_at timestamptz,
  payout_reference text,
  paid_out_at timestamptz,
  hold_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bsg_seller_settlements_amounts_check
    check (commission_amount + seller_net_amount = gross_item_amount)
);

create index if not exists bsg_seller_settlements_seller_status_idx
  on public.bsg_seller_settlements (seller_id, settlement_status, created_at desc);

create index if not exists bsg_seller_settlements_order_idx
  on public.bsg_seller_settlements (order_id);

alter table public.bsg_seller_settlements enable row level security;

comment on table public.bsg_seller_settlements is
  'Server-managed seller settlement ledger. Paystack fees are borne by BSG from its 2.15% commission; delivery fees are excluded from item commission.';
comment on column public.bsg_checkout_order_items.seller_id is
  'Seller ownership snapshot captured at checkout for future settlement; historical rows may remain null.';
comment on column public.bsg_checkout_order_items.owner_type_snapshot is
  'Listing owner type snapshot. Only marketplace items are eligible for seller commission.';
