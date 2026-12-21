-- issue_policies_for_payment() sets a policy to 'issued' once verified payments cover the premium,
-- and the app counts 'issued' policies, but the original check constraint did not allow that status.
alter table public.policies drop constraint if exists policies_status_check;
alter table public.policies add constraint policies_status_check
  check (status in ('pending', 'active', 'issued', 'expired', 'cancelled', 'lapsed'));
