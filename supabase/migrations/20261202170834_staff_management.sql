-- T-053: staff management for super admins — list staff, remove a role, reset a lost
-- authenticator, deactivate a person, and device binding (each staff browser/phone is
-- registered after sign-in; a revoked or extra device is refused).
--
-- Device binding: after sign-in the web app keeps a random 43-character device key in a
-- secure cookie and registers it here; only a keyed hash is stored. Limits: a rider may use
-- 1 active device, other staff 3. A new device beyond the limit is refused until a super
-- admin revokes an old one. Staff pages check the device on every load (web side).
-- Only super admins change anything; admins may view the list. Everything is audited.
-- Sellers are not staff here (their roles are managed in the seller portal).

create table public.staff_devices (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  key_hash    text not null unique,
  label       text not null check (char_length(label) between 1 and 120),
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  revoked_at  timestamptz,
  revoked_by  uuid references public.profiles (id)
);
create index staff_devices_profile_idx on public.staff_devices (profile_id) where revoked_at is null;
alter table public.staff_devices enable row level security;
create policy staff_devices_read on public.staff_devices for select to authenticated using (
  profile_id = (select auth.uid()) or (select private.is_admin())
);
revoke all on public.staff_devices from anon, authenticated;
grant select (id, profile_id, label, first_seen, last_seen, revoked_at) on public.staff_devices to authenticated;

create function private.is_staff_role(r public.app_role) returns boolean
language sql immutable set search_path = '' as $$
  select r not in ('seller_owner', 'seller_staff');
$$;
revoke all on function private.is_staff_role(public.app_role) from public, anon, authenticated;

create function private.require_super_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin']::public.app_role[]) then
    raise exception 'SUPER_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end $$;
revoke all on function private.require_super_admin() from public, anon, authenticated;

create function private.require_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  r text := btrim(coalesce(p_reason, ''));
begin
  if char_length(r) not between 3 and 300 then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  return r;
end $$;
revoke all on function private.require_reason(text) from public, anon, authenticated;

-- How many active devices a person may have: 1 for riders only, otherwise 3.
create function private.device_limit(p_profile uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when exists (
      select 1 from public.role_assignments ra
      where ra.profile_id = p_profile and ra.revoked_at is null and private.is_staff_role(ra.role)
        and ra.role <> 'rider')
    then 3 else 1 end;
$$;
revoke all on function private.device_limit(uuid) from public, anon, authenticated;

-- Called by staff pages after sign-in and on later visits.
-- Returns 'ok', 'revoked' (this device was switched off) or 'limit' (too many devices).
-- People with no staff role get 'ok' (nothing to bind).
create function public.check_my_device(p_key text, p_label text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  h text;
  d public.staff_devices;
  lbl text := left(coalesce(nullif(btrim(p_label), ''), 'Unknown device'), 120);
begin
  if me is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.role_assignments ra
                 where ra.profile_id = me and ra.revoked_at is null and private.is_staff_role(ra.role)) then
    return 'ok';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'DEVICE_KEY_INVALID' using errcode = 'check_violation';
  end if;
  h := private.identity_hash('staff_device', p_key);
  select * into d from public.staff_devices where key_hash = h;
  if found then
    if d.profile_id <> me then
      raise exception 'DEVICE_KEY_INVALID' using errcode = 'check_violation';
    end if;
    if d.revoked_at is not null then
      return 'revoked';
    end if;
    if d.last_seen < now() - interval '5 minutes' then
      update public.staff_devices set last_seen = now() where id = d.id;
    end if;
    return 'ok';
  end if;
  perform 1 from public.profiles where id = me for update;  -- one registration at a time
  if (select count(*) from public.staff_devices where profile_id = me and revoked_at is null)
     >= private.device_limit(me) then
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'staff_device_refused', 'profile', me::text, jsonb_build_object('label', lbl));
    return 'limit';
  end if;
  insert into public.staff_devices (profile_id, key_hash, label) values (me, h, lbl);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'staff_device_added', 'profile', me::text, jsonb_build_object('label', lbl));
  return 'ok';
end $$;

-- Staff list for admins: people with any active staff role, their roles, 2FA and devices.
create function public.admin_staff_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'name')
    from (
      select jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'email', p.email,
        'last_sign_in', u.last_sign_in_at,
        'has_2fa', exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
        'roles', (select jsonb_agg(jsonb_build_object('id', ra.id, 'role', ra.role, 'node', n.code,
                    'since', ra.granted_at) order by ra.granted_at)
                  from public.role_assignments ra left join public.nodes n on n.id = ra.node_id
                  where ra.profile_id = p.id and ra.revoked_at is null and private.is_staff_role(ra.role)),
        'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label,
                    'first_seen', d.first_seen, 'last_seen', d.last_seen) order by d.last_seen desc)
                  from public.staff_devices d where d.profile_id = p.id and d.revoked_at is null), '[]'::jsonb),
        'device_limit', private.device_limit(p.id)) as x
      from public.profiles p
      left join auth.users u on u.id = p.id
      where exists (select 1 from public.role_assignments ra
                    where ra.profile_id = p.id and ra.revoked_at is null and private.is_staff_role(ra.role))
    ) s), '[]'::jsonb);
end $$;

-- Never leave the company without an active super admin, and never let someone lock themself out.
create function private.guard_staff_change(p_actor uuid, p_target uuid, p_removes_super boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_target = p_actor then
    raise exception 'NOT_ON_YOURSELF' using errcode = 'check_violation';
  end if;
  if p_removes_super and (select count(distinct profile_id) from public.role_assignments
                          where role = 'super_admin' and revoked_at is null and profile_id <> p_target) = 0 then
    raise exception 'LAST_SUPER_ADMIN' using errcode = 'check_violation';
  end if;
end $$;
revoke all on function private.guard_staff_change(uuid, uuid, boolean) from public, anon, authenticated;

create function public.admin_revoke_staff_role(p_assignment uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_super_admin();
  why text := private.require_reason(p_reason);
  ra public.role_assignments;
begin
  select * into ra from public.role_assignments where id = p_assignment and revoked_at is null for update;
  if not found or not private.is_staff_role(ra.role) then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  perform private.guard_staff_change(me, ra.profile_id, ra.role = 'super_admin');
  update public.role_assignments set revoked_at = now() where id = ra.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'staff_role_revoked', 'profile', ra.profile_id::text,
    jsonb_build_object('role', ra.role, 'node', ra.node_id), jsonb_build_object('reason', why));
end $$;

create function public.admin_revoke_staff_device(p_device uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_super_admin();
  why text := private.require_reason(p_reason);
  d public.staff_devices;
begin
  select * into d from public.staff_devices where id = p_device and revoked_at is null for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  update public.staff_devices set revoked_at = now(), revoked_by = me where id = d.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'staff_device_revoked', 'profile', d.profile_id::text,
    jsonb_build_object('device', d.id, 'label', d.label), jsonb_build_object('reason', why));
end $$;

-- Lost phone: remove the person's authenticator and sign them out everywhere; they enrol a new
-- one at their next sign-in (ADR 0011).
create function public.admin_reset_staff_2fa(p_profile uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_super_admin();
  why text := private.require_reason(p_reason);
  n int;
begin
  perform private.guard_staff_change(me, p_profile, false);
  if not exists (select 1 from public.role_assignments where profile_id = p_profile and revoked_at is null
                 and private.is_staff_role(role)) then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  delete from auth.mfa_factors where user_id = p_profile;
  get diagnostics n = row_count;
  delete from auth.sessions where user_id = p_profile;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'staff_2fa_reset', 'profile', p_profile::text, jsonb_build_object('reason', why, 'factors_removed', n));
end $$;

-- Leaver: remove every staff role, switch off every device, cancel open invites and sign out.
-- The person's account itself stays (they may also be a seller or a buyer).
create function public.admin_deactivate_staff(p_profile uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_super_admin();
  why text := private.require_reason(p_reason);
  roles_n int;
  dev_n int;
  em text;
begin
  perform private.guard_staff_change(me, p_profile,
    exists (select 1 from public.role_assignments where profile_id = p_profile and role = 'super_admin' and revoked_at is null));
  update public.role_assignments set revoked_at = now()
  where profile_id = p_profile and revoked_at is null and private.is_staff_role(role);
  get diagnostics roles_n = row_count;
  if roles_n = 0 then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  update public.staff_devices set revoked_at = now(), revoked_by = me where profile_id = p_profile and revoked_at is null;
  get diagnostics dev_n = row_count;
  select email into em from public.profiles where id = p_profile;
  update public.staff_invites set cancelled_at = now()
  where email = lower(em) and accepted_at is null and cancelled_at is null;
  delete from auth.sessions where user_id = p_profile;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'staff_deactivated', 'profile', p_profile::text,
    jsonb_build_object('reason', why, 'roles_removed', roles_n, 'devices_revoked', dev_n));
  return jsonb_build_object('roles_removed', roles_n, 'devices_revoked', dev_n);
end $$;

revoke all on function public.check_my_device(text, text) from public, anon;
revoke all on function public.admin_staff_list() from public, anon;
revoke all on function public.admin_revoke_staff_role(uuid, text) from public, anon;
revoke all on function public.admin_revoke_staff_device(uuid, text) from public, anon;
revoke all on function public.admin_reset_staff_2fa(uuid, text) from public, anon;
revoke all on function public.admin_deactivate_staff(uuid, text) from public, anon;
grant execute on function public.check_my_device(text, text) to authenticated;
grant execute on function public.admin_staff_list() to authenticated;
grant execute on function public.admin_revoke_staff_role(uuid, text) to authenticated;
grant execute on function public.admin_revoke_staff_device(uuid, text) to authenticated;
grant execute on function public.admin_reset_staff_2fa(uuid, text) to authenticated;
grant execute on function public.admin_deactivate_staff(uuid, text) to authenticated;
