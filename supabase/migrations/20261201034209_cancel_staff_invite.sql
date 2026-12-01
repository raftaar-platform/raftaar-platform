-- T-104: a super admin (with 2FA) can withdraw an invite that has not been accepted yet,
-- for example one sent to a mistyped email. Accepted invites stay as history; removing a
-- role that is already active is staff management (T-053).
create function public.cancel_staff_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.staff_invites%rowtype;
begin
  if not private.has_any_role(array['super_admin']::public.app_role[]) then
    raise exception 'SUPER_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into inv from public.staff_invites where id = p_invite for update;
  if not found then
    raise exception 'INVITE_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if inv.accepted_at is not null or inv.cancelled_at is not null then
    raise exception 'INVITE_CLOSED' using errcode = 'check_violation';
  end if;
  update public.staff_invites set cancelled_at = now() where id = p_invite;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value)
  values ((select auth.uid()), 'staff_invite_cancelled', 'staff_invite', inv.email,
          jsonb_build_object('role', inv.role));
end $$;
revoke all on function public.cancel_staff_invite(uuid) from public, anon;
grant execute on function public.cancel_staff_invite(uuid) to authenticated;
