-- Manual M-Pesa (Paybill / Till) recording, and policy status: pending -> issued -> expired.
-- Policy statuses: pending, issued (paid; replaces 'active'), expired (cover end date passed), cancelled, lapsed (kept from the original list).
-- The policies table is Charles's (status, end_date, updated_at confirmed); the migration still looks the columns up by name.
-- If it cannot, it stops with a clear message: edit the two name lists below.

alter table public.payments add column if not exists mpesa_channel text;
alter table public.payments drop constraint if exists payments_mpesa_channel_check;
alter table public.payments add constraint payments_mpesa_channel_check
  check (mpesa_channel in ('direct', 'paybill', 'till', 'stk'));  -- stk = pushed from the app; direct/paybill/till = recorded by staff
update public.payments set mpesa_channel = 'stk'
  where mpesa_channel is null and payment_method = 'mpesa' and checkout_request_id is not null;

do $do$
declare
  sc text;   -- status column
  ec text;   -- cover end-date column
  ct text;
  con record;
begin
  select column_name, data_type into sc, ct from information_schema.columns
   where table_schema = 'public' and table_name = 'policies' and column_name in ('policy_status', 'status')
   order by (column_name = 'policy_status') desc limit 1;
  select column_name into ec from information_schema.columns
   where table_schema = 'public' and table_name = 'policies'
     and column_name in ('end_date', 'cover_end_date', 'cover_end', 'expiry_date', 'expires_on') limit 1;

  if sc is null or ec is null then
    raise exception 'Cannot find the policies status or end-date column. Edit this migration with the real names.';
  end if;
  if ct not in ('text', 'character varying') then
    raise exception 'policies.% is a % column. Add the values issued and expired to that type instead.', sc, ct;
  end if;

  -- Replace the old status check with the new list. NOT VALID leaves existing rows untouched.
  for con in select conname from pg_constraint
              where conrelid = 'public.policies'::regclass and contype = 'c'
                and pg_get_constraintdef(oid) ilike '%' || sc || '%' loop
    execute format('alter table public.policies drop constraint %I', con.conname);
  end loop;
  execute format('update public.policies set %1$I = %2$L where %1$I = %3$L', sc, 'issued', 'active');
  execute format('alter table public.policies add constraint policies_status_check check (%I in (%L, %L, %L, %L, %L)) not valid',
                 sc, 'pending', 'issued', 'expired', 'cancelled', 'lapsed');

  -- One shared step: a confirmed payment issues its policy. Used by manual recording, the callback and status checks.
  execute format($fmt$
create or replace function public.issue_policies_for_payment(p_payment_id uuid)
returns integer language plpgsql as $f$
declare pay public.payments%%rowtype; n integer;
begin
  select * into pay from public.payments where id = p_payment_id;
  if not found or pay.payment_status <> 'confirmed' then return 0; end if;
  update public.policies set %1$I = 'issued', updated_at = now()
   where (id = pay.policy_id or (pay.policy_id is null and quotation_id = pay.quotation_id))
     and coalesce(%1$I, '') not in ('issued', 'cancelled', 'expired');
  get diagnostics n = row_count;
  return n;
end $f$;
$fmt$, sc);

  -- Daily job: an issued policy whose cover end date has passed becomes expired
  execute format($fmt$
create or replace function public.expire_policies()
returns integer language plpgsql as $f$
declare n integer;
begin
  update public.policies set %1$I = 'expired', updated_at = now() where %1$I = 'issued' and %2$I < current_date;
  get diagnostics n = row_count;
  return n;
end $f$;
$fmt$, sc, ec);
end
$do$;

-- Records a manual (Paybill / Till / direct) M-Pesa payment and issues the policy, in one transaction.
create or replace function public.record_mpesa_payment(
  p_payment_id uuid, p_receipt text, p_amount numeric, p_paid_on timestamptz,
  p_channel text, p_recorded_by uuid, p_accept_mismatch boolean default false
) returns jsonb language plpgsql as $f$
declare pay public.payments%rowtype; issued integer;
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
      payment_status = 'confirmed', payment_date = p_paid_on, transaction_reference = p_receipt,
      mpesa_channel = p_channel, recorded_by = p_recorded_by, needs_review = false
    where id = p_payment_id;
  exception when unique_violation then
    raise exception 'duplicate_receipt';
  end;

  issued := public.issue_policies_for_payment(p_payment_id);
  return jsonb_build_object('policies_issued', issued);
end $f$;

-- The functions update policies as service_role, which needs explicit privileges on Charles's table
grant select, update on public.policies to service_role;

-- Only the Edge Functions (service role) may call these
revoke all on function public.issue_policies_for_payment(uuid) from public, anon, authenticated;
revoke all on function public.expire_policies() from public, anon, authenticated;
revoke all on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.issue_policies_for_payment(uuid) to service_role;
grant execute on function public.expire_policies() to service_role;
grant execute on function public.record_mpesa_payment(uuid, text, numeric, timestamptz, text, uuid, boolean) to service_role;

-- Run the expiry job every night at 00:05 East Africa Time (21:05 UTC), if pg_cron can be enabled
do $do$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('expire-policies', '5 21 * * *', 'select public.expire_policies()');
exception when others then
  raise notice 'pg_cron not available (%). Enable it under Database > Extensions, then run: select cron.schedule(''expire-policies'', ''5 21 * * *'', ''select public.expire_policies()'');', sqlerrm;
end
$do$;