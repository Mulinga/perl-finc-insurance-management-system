
-- Prevent duplicate M-Pesa receipts in the field used by the application.
-- If legacy duplicate references exist, resolve them before applying this migration.
do $$
begin
  if exists (
    select upper(transaction_reference)
      from public.payments
     where payment_method = 'mpesa' and transaction_reference is not null
     group by upper(transaction_reference)
    having count(*) > 1
  ) then
    raise exception 'Duplicate M-Pesa transaction_reference values exist. Resolve them before applying migration 005.';
  end if;
end $$;

create unique index if not exists payments_mpesa_transaction_reference_key
  on public.payments (upper(transaction_reference))
  where payment_method = 'mpesa' and transaction_reference is not null;

-- Payment integration hardening: provider-confirmed STK payments are verified only
-- after the callback amount is reconciled. Manually recorded Paybill/Till payments
-- remain pending admin verification and cannot issue a policy automatically.

alter table public.payments
  add column if not exists needs_review boolean not null default false;

create index if not exists payments_needs_review_idx
  on public.payments(needs_review) where needs_review = true;

-- A policy is issued only when the total of confirmed AND verified payments
-- linked to that policy covers the full premium.
create or replace function public.issue_policies_for_payment(p_payment_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  verified_total numeric(14,2);
  n integer := 0;
begin
  select * into pay from public.payments where id = p_payment_id;
  if not found or pay.payment_status <> 'confirmed'
     or pay.verification_status <> 'verified' or pay.needs_review then
    return 0;
  end if;

  if pay.policy_id is not null then
    select coalesce(sum(amount),0) into verified_total
      from public.payments
     where policy_id = pay.policy_id
       and payment_status = 'confirmed'
       and verification_status = 'verified'
       and needs_review = false;
    update public.policies
       set status = 'issued', updated_at = now()
     where id = pay.policy_id
       and verified_total >= premium_amount
       and status not in ('issued','cancelled','expired');
    get diagnostics n = row_count;
  elsif pay.quotation_id is not null then
    -- A quotation-linked payment does not identify which insurer policy to issue.
    -- Leave it for staff to associate with a policy.
    return 0;
  end if;
  return n;
end;
$$;

-- Reconcile any payment whose verification is changed to verified.
create or replace function public.issue_policy_after_verified_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.payment_status = 'confirmed'
     and new.verification_status = 'verified'
     and new.needs_review = false
     and (tg_op = 'INSERT'
       or old.verification_status is distinct from new.verification_status
       or old.payment_status is distinct from new.payment_status
       or old.needs_review is distinct from new.needs_review) then
    perform public.issue_policies_for_payment(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists issue_policy_after_verified_payment on public.payments;
create trigger issue_policy_after_verified_payment
after insert or update of payment_status, verification_status, needs_review
on public.payments
for each row execute function public.issue_policy_after_verified_payment();

revoke all on function public.issue_policies_for_payment(uuid) from public, anon, authenticated;
revoke all on function public.issue_policy_after_verified_payment() from public, anon, authenticated;
grant execute on function public.issue_policies_for_payment(uuid) to service_role;

-- A manual Paybill/Till/direct record is not independently verified by this system.
-- Keep it pending admin verification; never issue a policy from the recording action.
create or replace function public.record_mpesa_payment(
  p_payment_id uuid, p_receipt text, p_amount numeric, p_paid_on timestamptz,
  p_channel text, p_recorded_by uuid, p_accept_mismatch boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $f$
declare pay public.payments%rowtype;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  if pay.payment_method <> 'mpesa' then raise exception 'not_mpesa'; end if;
  if pay.payment_status <> 'pending' then raise exception 'not_pending'; end if;
  if round(pay.amount) <> round(p_amount) and not p_accept_mismatch then
    raise exception 'amount_mismatch:%', pay.amount;
  end if;

  begin
    update public.payments set
      payment_status = 'confirmed',
      payment_date = p_paid_on,
      transaction_reference = p_receipt,
      mpesa_channel = p_channel,
      recorded_by = p_recorded_by,
      verification_status = 'pending',
      verified_by = null,
      verified_at = null,
      needs_review = (round(pay.amount) <> round(p_amount))
    where id = p_payment_id;
  exception when unique_violation then
    raise exception 'duplicate_receipt';
  end;

  return jsonb_build_object('policies_issued', 0, 'verification_required', true);
end;
$f$;

revoke all on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean) to service_role;

-- Admin-only verification for manually recorded Paybill/Till/direct receipts.
create or replace function public.verify_mpesa_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  issued_count integer := 0;
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role then
    raise exception 'admin_required';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'verification_reason_required';
  end if;

  select * into pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  if pay.payment_method <> 'mpesa' or pay.payment_status <> 'confirmed' then
    raise exception 'payment_not_confirmed';
  end if;
  if pay.verification_status <> 'pending' then
    raise exception 'payment_already_reviewed';
  end if;

  if p_approve then
    update public.payments set
      verification_status = 'verified',
      verified_by = auth.uid(),
      verified_at = now(),
      needs_review = false,
      notes = concat_ws(E'\n', notes, 'Admin verification: ' || btrim(p_reason))
    where id = p_payment_id;
    select count(*) into issued_count from public.policies
     where status = 'issued'
       and (id = pay.policy_id or (pay.policy_id is null and quotation_id = pay.quotation_id));
  else
    update public.payments set
      verification_status = 'rejected',
      verified_by = auth.uid(),
      verified_at = now(),
      needs_review = false,
      notes = concat_ws(E'\n', notes, 'Admin rejection: ' || btrim(p_reason))
    where id = p_payment_id;
  end if;

  insert into public.approval_history(entity_type, entity_id, action, previous_status, new_status, reason, performed_by)
  values ('payment', p_payment_id, case when p_approve then 'verified' else 'rejected' end,
    'pending', case when p_approve then 'verified' else 'rejected' end, btrim(p_reason), auth.uid());

  return jsonb_build_object('verified', p_approve, 'policies_issued', issued_count);
end;
$$;

revoke all on function public.verify_mpesa_payment(uuid, boolean, text) from public, anon;
grant execute on function public.verify_mpesa_payment(uuid, boolean, text) to authenticated;
