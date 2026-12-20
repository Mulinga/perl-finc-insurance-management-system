-- M-Pesa STK support. Written to sit on top of the initial migration: it adds what is missing
-- and leaves existing columns alone. REVIEW against 20261203_001_initial_schema.sql before running.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.payments
  add column if not exists quotation_id uuid references public.quotations(id),
  add column if not exists policy_id uuid references public.policies(id),
  add column if not exists amount numeric(12,2),
  add column if not exists phone text,
  add column if not exists reference text,              -- our unique PAY-XXXXXXXX reference
  add column if not exists checkout_request_id text,    -- Daraja CheckoutRequestID, matches the callback
  add column if not exists status text not null default 'pending',
  add column if not exists mpesa_receipt text,
  add column if not exists transaction_date text,       -- Daraja format yyyymmddhhmmss
  add column if not exists provider_response jsonb,
  add column if not exists created_by uuid references auth.users(id);

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'paid', 'failed', 'unknown'));

create unique index if not exists payments_reference_key on public.payments (reference);
create unique index if not exists payments_checkout_key on public.payments (checkout_request_id) where checkout_request_id is not null;
create unique index if not exists payments_receipt_key on public.payments (mpesa_receipt) where mpesa_receipt is not null;
create index if not exists payments_pending_idx on public.payments (created_at) where status = 'pending';

alter table public.payments enable row level security; -- existing policies stay as Charles wrote them

-- One row per callback received: makes processing idempotent and gives an audit trail
create table if not exists public.mpesa_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,                        -- CheckoutRequestID
  payment_id uuid references public.payments(id),
  status text not null,
  receipt text,
  amount numeric(12,2),
  payload jsonb not null,
  received_at timestamptz not null default now()
);
alter table public.mpesa_events enable row level security; -- no policies: only the service role (Edge Functions) can access
