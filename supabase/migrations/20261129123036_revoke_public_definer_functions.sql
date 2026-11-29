-- T-017 hotfix (finding 1): privileged SECURITY DEFINER functions were callable by the
-- anonymous role through /rest/v1/rpc. Close that while the schema rebuild is pending.
-- get_my_* stay executable by signed-in users because existing RLS policies call them.

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

revoke execute on function public.get_my_role()       from public, anon;
revoke execute on function public.get_my_profile_id() from public, anon;
revoke execute on function public.get_my_seller_id()  from public, anon;
revoke execute on function public.get_my_rider_id()   from public, anon;
