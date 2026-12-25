create table if not exists public.bsg_company_order_email_outbox (
  order_id uuid primary key references public.bsg_company_checkout_orders(id) on delete cascade,
  recipient_email text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bsg_company_order_email_outbox enable row level security;
revoke all on public.bsg_company_order_email_outbox from anon, authenticated;
grant all on public.bsg_company_order_email_outbox to service_role;

create or replace function public.claim_bsg_company_order_email(p_order_id uuid, p_recipient_email text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare claimed integer;
begin
  if p_recipient_email is null or length(trim(p_recipient_email)) < 5 then
    return false;
  end if;
  insert into public.bsg_company_order_email_outbox(order_id, recipient_email)
  values (p_order_id, lower(trim(p_recipient_email)))
  on conflict (order_id) do nothing;

  update public.bsg_company_order_email_outbox
     set status = 'sending', attempts = attempts + 1,
         last_error = null, updated_at = now()
   where order_id = p_order_id
     and status in ('pending','failed')
     and recipient_email = lower(trim(p_recipient_email));
  get diagnostics claimed = row_count;
  return claimed = 1;
end;
$$;

create or replace function public.finish_bsg_company_order_email(
  p_order_id uuid, p_sent boolean, p_error text default null
) returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.bsg_company_order_email_outbox
     set status = case when p_sent then 'sent' else 'failed' end,
         sent_at = case when p_sent then now() else sent_at end,
         last_error = case when p_sent then null else left(coalesce(p_error,'Email delivery failed'),500) end,
         updated_at = now()
   where order_id = p_order_id and status = 'sending';
$$;

revoke all on function public.claim_bsg_company_order_email(uuid,text) from public, anon, authenticated;
revoke all on function public.finish_bsg_company_order_email(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.claim_bsg_company_order_email(uuid,text) to service_role;
grant execute on function public.finish_bsg_company_order_email(uuid,boolean,text) to service_role;
