-- T-017 hotfix (finding 1): privileged SECURITY DEFINER functions were callable by the
-- anonymous role through /rest/v1/rpc. Close that while the schema rebuild is pending.
-- get_my_* stay executable by signed-in users because existing RLS policies call them.

-- (Guarded: these prototype functions exist only in the original production database.)
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.get_my_role()') is not null then
    revoke execute on function public.get_my_role() from public, anon;
  end if;
  if to_regprocedure('public.get_my_profile_id()') is not null then
    revoke execute on function public.get_my_profile_id() from public, anon;
  end if;
  if to_regprocedure('public.get_my_seller_id()') is not null then
    revoke execute on function public.get_my_seller_id() from public, anon;
  end if;
  if to_regprocedure('public.get_my_rider_id()') is not null then
    revoke execute on function public.get_my_rider_id() from public, anon;
  end if;
end $$;
