-- Lock down the server-managed seller settlement ledger.
-- RLS remains enabled; no client-facing policies are created yet.
-- Only trusted server code using the Supabase service_role may access this table.

alter table public.bsg_seller_settlements enable row level security;

revoke all on table public.bsg_seller_settlements from anon, authenticated;
grant all on table public.bsg_seller_settlements to service_role;

-- Explicitly ensure the client roles cannot access the ledger through the Data API.
-- With RLS enabled and no policies, access is denied even if a future table grant is added.
