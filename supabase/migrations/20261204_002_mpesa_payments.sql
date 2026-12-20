-- Daraja STK support, extending the existing Perl Finc payments table.

alter table public.payments
  add column if not exists phone text,
  add column if not exists reference text,
  add column if not exists checkout_request_id text,
  add column if not exists transaction_date text,
  add column if not exists provider_response jsonb;

create unique index if not exists payments_reference_key
  on public.payments (reference)
  where reference is not null;

create unique index if not exists payments_checkout_key
  on public.payments (checkout_request_id)
  where checkout_request_id is not null;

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