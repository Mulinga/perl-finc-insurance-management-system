-- Perl Finc: manual M-Pesa Paybill / Till / direct receipt capture.
-- Manual receipts are recorded as confirmed but remain unverified until an admin
-- explicitly verifies them in migration 006. This migration preserves policy status
-- values from the initial schema: pending, active, expired, cancelled, lapsed.

alter table public.payments
  add column if not exists mpesa_channel text;

alter table public.payments
  drop constraint if exists payments_mpesa_channel_check;

alter table public.payments
  add constraint payments_mpesa_channel_check
  check (mpesa_channel is null or mpesa_channel in ('direct', 'paybill', 'till', 'stk'));

update public.payments
   set mpesa_channel = 'stk'
 where mpesa_channel is null
   and payment_method = 'mpesa'
   and checkout_request_id is not null;

-- Record a manually supplied M-Pesa receipt. It is NOT admin-verified here.
create or replace function public.record_mpesa_payment(
  p_payment_id uuid,
  p_receipt text,
  p_amount numeric,
  p_paid_on timestamptz,
  p_channel text,
  p_recorded_by uuid,
  p_accept_mismatch boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  mismatch boolean;
begin
  if p_channel not in ('direct', 'paybill', 'till') then
    raise exception 'invalid_manual_mpesa_channel';
  end if;
  if nullif(btrim(p_receipt), '') is null then
    raise exception 'receipt_required';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  select * into pay
    from public.payments
   where id = p_payment_id
   for update;

  if not found then raise exception 'payment_not_found'; end if;
  if pay.payment_method <> 'mpesa' then raise exception 'not_mpesa'; end if;
  if pay.payment_status <> 'pending' then raise exception 'not_pending'; end if;

  mismatch := round(pay.amount, 2) <> round(p_amount, 2);
  if mismatch and not p_accept_mismatch then
    raise exception 'amount_mismatch:%', pay.amount;
  end if;

  begin
    update public.payments
       set payment_status = 'confirmed',
           payment_date = p_paid_on,
           transaction_reference = upper(btrim(p_receipt)),
           mpesa_channel = p_channel,
           recorded_by = p_recorded_by,
           verification_status = 'pending',
           verified_by = null,
           verified_at = null,
           needs_review = mismatch,
           notes = concat_ws(E'\n', notes,
             case when mismatch then 'Amount mismatch flagged for administrator review.' end)
     where id = p_payment_id;
  exception when unique_violation then
    raise exception 'duplicate_receipt';
  end;

  return jsonb_build_object(
    'recorded', true,
    'verification_required', true,
    'needs_review', mismatch,
    'policies_issued', 0
  );
end;
$$;

revoke all on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean)
  to service_role;
