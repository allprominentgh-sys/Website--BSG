create table if not exists public.bsg_visitor_enquiries (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null check (char_length(email) <= 254),
  phone text,
  subject text not null check (char_length(trim(subject)) between 2 and 120),
  message text not null check (char_length(trim(message)) between 10 and 5000),
  status text not null default 'NEW' check (status in ('NEW', 'IN_PROGRESS', 'RESOLVED', 'SPAM')),
  source text not null default 'HOMEPAGE_FOOTER',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bsg_visitor_enquiries_status_created_idx on public.bsg_visitor_enquiries (status, created_at desc);
alter table public.bsg_visitor_enquiries enable row level security;
revoke all on table public.bsg_visitor_enquiries from anon, authenticated;
grant all on table public.bsg_visitor_enquiries to service_role;