-- The activation guard only covered 'active'. 'issued' also means the premium has been received and verified,
-- so block any direct move to 'issued' (or active -> issued) unless verified payments cover the premium.
create or replace function public.enforce_policy_activation_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  verified_total numeric(14,2);
begin
  if new.status in ('active', 'issued')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select coalesce(sum(p.amount), 0) into verified_total
      from public.payments p
     where p.policy_id = new.id
       and p.payment_status = 'confirmed'
       and p.verification_status = 'verified';
    if verified_total < new.premium_amount then
      raise exception 'Policy cannot be activated: full premium must be received and admin-verified.';
    end if;
  end if;
  return new;
end;
$$;
