-- T-051 staff 2FA (FL-01): the admin, super_admin and finance roles only count in a session
-- verified with a second factor (Supabase Auth MFA, authenticator app; JWT claim aal = aal2).
-- Enforced inside private.has_any_role, which every staff RPC and RLS policy already uses,
-- so no single function can forget the check.

create function private.role_needs_mfa(r public.app_role) returns boolean
language sql immutable set search_path = '' as $$
  select r in ('super_admin', 'admin', 'finance');
$$;

create function private.session_has_mfa() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

revoke all on function private.role_needs_mfa(public.app_role), private.session_has_mfa()
  from public, anon, authenticated;

create or replace function private.has_any_role(roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid())
      and ra.revoked_at is null
      and ra.role = any (roles)
      and (not private.role_needs_mfa(ra.role) or private.session_has_mfa())
  );
$$;

-- Lets the web app send staff to the 2FA screen: 'none' (no staff role that needs 2FA),
-- 'required' (has such a role, session not yet verified) or 'verified'.
create function public.my_staff_mfa_status() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (
      select 1 from public.role_assignments ra
      where ra.profile_id = (select auth.uid())
        and ra.revoked_at is null
        and private.role_needs_mfa(ra.role)
    ) then 'none'
    when private.session_has_mfa() then 'verified'
    else 'required'
  end;
$$;

revoke all on function public.my_staff_mfa_status() from public, anon;
grant execute on function public.my_staff_mfa_status() to authenticated;
