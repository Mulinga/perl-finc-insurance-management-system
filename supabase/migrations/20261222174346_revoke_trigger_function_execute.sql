-- Trigger-only functions should not be callable through the API (anon/authenticated RPC).
revoke execute on function public.enforce_policy_activation_payment() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- rls_auto_enable() exists only on projects where it was created by hand (production).
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
