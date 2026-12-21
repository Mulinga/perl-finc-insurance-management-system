-- Perl Finc: M-Pesa STK support, reconciled with the existing payments schema.
-- This migration deliberately reuses payment_status and transaction_reference.
-- It does NOT create a second payment status column or a second amount column.

alter table public.payments
  add column if not exists phone text,
  add column if not exists reference text,
  add column if not exists checkout_request_id text,
  add column if not exists transaction_date text,
  add column if not exists provider_response jsonb;

create unique index if not exists payments_reference_key
  on public.payments(reference)
  where reference is not null;

create unique index if not exists payments_checkout_request_key
  on public.payments(checkout_request_id)
  where checkout_request_id is not null;

-- One row per Daraja callback. Only trusted Edge Functions using service_role
-- should access this table; no authenticated-user policies are created.
create table if not exists public.mpesa_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  payment_id uuid references public.payments(id),
  status text not null,
  receipt text,
  amount numeric(12,2),
  payload jsonb not null,
  received_at timestamptz not null default now()
);

alter table public.mpesa_events enable row level security;
revoke all on public.mpesa_events from anon, authenticated;
grant select, insert, update on public.mpesa_events to service_role;
