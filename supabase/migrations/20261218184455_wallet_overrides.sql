-- T-142 (FL-18, ADR 0028): rider wallet overrides with a two-person rule.
-- Founder decision 16 Dec 2026:
--   * temporary unlock of a cash-locked rider (BR-02): hub manager of the rider's hub (or an admin)
--     asks, a different finance/admin person approves; valid until midnight Pakistan time;
--     cash limit while unlocked PKR 40,000; at most 2 approved unlocks per rider in 7 days;
--   * manual lock by finance/admin with a reason, effective at once; release needs a second person.
-- Same rules as packages/domain/src/wallet-override.ts.

create table public.rider_wallet_overrides (
  id                  uuid primary key default gen_random_uuid(),
  rider_id            uuid not null references public.riders (profile_id),
  kind                text not null check (kind in ('TEMP_UNLOCK', 'MANUAL_LOCK')),
  status              text not null check (status in ('PENDING', 'ACTIVE', 'ENDED', 'REJECTED')),
  reason              text not null check (char_length(btrim(reason)) between 5 and 500),
  limit_minor         bigint check (limit_minor is null or limit_minor > 0),
  valid_until         timestamptz,
  requested_by        uuid not null references public.profiles (id),
  approved_by         uuid references public.profiles (id),
  approved_at         timestamptz,
  release_requested_by uuid references public.profiles (id),
  release_reason      text,
  ended_by            uuid references public.profiles (id),
  ended_at            timestamptz,
  created_at          timestamptz not null default now(),
  constraint temp_has_limit check (kind <> 'TEMP_UNLOCK' or (limit_minor is not null and valid_until is not null)),
  constraint two_people check (approved_by is null or approved_by <> requested_by),
  constraint release_two_people check (ended_by is null or kind <> 'MANUAL_LOCK' or release_requested_by is null
                                       or ended_by <> release_requested_by)
);
create index rider_wallet_overrides_rider_idx on public.rider_wallet_overrides (rider_id, status);
create unique index rider_wallet_overrides_one_manual on public.rider_wallet_overrides (rider_id)
  where kind = 'MANUAL_LOCK' and status = 'ACTIVE';
create unique index rider_wallet_overrides_one_pending on public.rider_wallet_overrides (rider_id)
  where kind = 'TEMP_UNLOCK' and status in ('PENDING', 'ACTIVE');
alter table public.rider_wallet_overrides enable row level security;
grant select on public.rider_wallet_overrides to authenticated;
create policy rider_wallet_overrides_read on public.rider_wallet_overrides for select to authenticated using (
  rider_id = (select auth.uid())
  or (select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]))
  or exists (select 1 from public.riders r where r.profile_id = rider_id and r.home_node_id in (select private.my_node_ids())));

create function private.rider_manually_locked(p_rider uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rider_wallet_overrides
                 where rider_id = p_rider and kind = 'MANUAL_LOCK' and status = 'ACTIVE');
$$;

create function private.rider_temp_unlock_limit(p_rider uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select max(limit_minor) from public.rider_wallet_overrides
  where rider_id = p_rider and kind = 'TEMP_UNLOCK' and status = 'ACTIVE' and valid_until > now();
$$;

-- BR-02 status after overrides (every caller already treats 'LOCKED' as "no COD jobs").
create or replace function private.rider_cash_status(p_rider uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  cash bigint := private.rider_cash_minor(p_rider);
  s public.money_settings;
  unlock bigint;
begin
  select ms.* into s from public.riders r
  join public.nodes n on n.id = r.home_node_id
  join public.cities c on c.id = n.city_id
  join public.money_settings ms on ms.country_code = c.country_code
  where r.profile_id = p_rider;
  if not found then return null; end if;
  if private.rider_manually_locked(p_rider) then return 'LOCKED'; end if;
  if cash >= s.rider_cash_lock_minor then
    unlock := private.rider_temp_unlock_limit(p_rider);
    if unlock is not null and cash < unlock then return 'WARN'; end if;
    return 'LOCKED';
  end if;
  if cash >= s.rider_cash_warn_minor then return 'WARN'; end if;
  return 'OK';
end $$;

create function private.is_rider_hub_manager(p_rider uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.riders r join public.role_assignments ra on ra.node_id = r.home_node_id
    where r.profile_id = p_rider and ra.profile_id = (select auth.uid()) and ra.revoked_at is null
      and ra.role = 'hub_manager')
  and private.has_any_role(array['hub_manager']::public.app_role[]);
$$;

create function private.is_wallet_approver() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['finance', 'super_admin', 'admin']::public.app_role[]);
$$;

-- Hub manager (or admin) asks for a temporary unlock of a cash-locked rider.
create function public.request_wallet_unlock(p_rider uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  cash bigint;
  s public.money_settings;
begin
  if not (private.is_rider_hub_manager(p_rider) or private.is_wallet_approver()) then
    raise exception 'HUB_MANAGER_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then return 'reason'; end if;
  if private.rider_manually_locked(p_rider) then return 'manual_lock'; end if;
  select ms.* into s from public.riders r join public.nodes n on n.id = r.home_node_id
  join public.cities c on c.id = n.city_id join public.money_settings ms on ms.country_code = c.country_code
  where r.profile_id = p_rider;
  if not found then return 'no_rider'; end if;
  cash := private.rider_cash_minor(p_rider);
  if cash < s.rider_cash_lock_minor then return 'not_locked'; end if;
  if cash >= 4000000 then return 'over_limit'; end if;
  if (select count(*) from public.rider_wallet_overrides where rider_id = p_rider and kind = 'TEMP_UNLOCK'
      and approved_at > now() - interval '7 days') >= 2 then return 'too_many'; end if;
  -- An expired active unlock is closed before a new request.
  update public.rider_wallet_overrides set status = 'ENDED', ended_at = now()
  where rider_id = p_rider and kind = 'TEMP_UNLOCK' and status = 'ACTIVE' and valid_until <= now();
  if exists (select 1 from public.rider_wallet_overrides where rider_id = p_rider and kind = 'TEMP_UNLOCK'
             and status in ('PENDING', 'ACTIVE')) then return 'already'; end if;
  insert into public.rider_wallet_overrides (rider_id, kind, status, reason, limit_minor, valid_until, requested_by)
  values (p_rider, 'TEMP_UNLOCK', 'PENDING', btrim(p_reason), 4000000,
          (date_trunc('day', private.pk_now()) + interval '1 day') at time zone 'Asia/Karachi', me);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'wallet_unlock_requested', 'rider', p_rider::text, jsonb_build_object('cash', cash, 'reason', btrim(p_reason)));
  return 'ok';
end $$;

-- A different finance/admin person approves or rejects; approval counts toward the 2-in-7-days limit.
create function public.decide_wallet_unlock(p_override uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.rider_wallet_overrides;
begin
  if not private.is_wallet_approver() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.rider_wallet_overrides where id = p_override and kind = 'TEMP_UNLOCK' for update;
  if not found then return 'not_found'; end if;
  if o.status <> 'PENDING' then return 'decided'; end if;
  if o.requested_by = me then return 'same_person'; end if;
  if o.valid_until <= now() then
    update public.rider_wallet_overrides set status = 'ENDED', ended_at = now() where id = o.id;
    return 'expired';
  end if;
  if p_approve then
    if private.rider_manually_locked(o.rider_id) then return 'manual_lock'; end if;
    if (select count(*) from public.rider_wallet_overrides where rider_id = o.rider_id and kind = 'TEMP_UNLOCK'
        and approved_at > now() - interval '7 days') >= 2 then return 'too_many'; end if;
    update public.rider_wallet_overrides set status = 'ACTIVE', approved_by = me, approved_at = now() where id = o.id;
  else
    update public.rider_wallet_overrides set status = 'REJECTED', ended_by = me, ended_at = now() where id = o.id;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_approve then 'wallet_unlock_approved' else 'wallet_unlock_rejected' end,
          'rider', o.rider_id::text, jsonb_build_object('override', o.id, 'until', o.valid_until));
  return 'ok';
end $$;

-- Finance/admin lock a rider at once (no second person needed to lock).
create function public.lock_rider_wallet(p_rider uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not private.is_wallet_approver() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then return 'reason'; end if;
  if not exists (select 1 from public.riders where profile_id = p_rider) then return 'no_rider'; end if;
  if private.rider_manually_locked(p_rider) then return 'already'; end if;
  insert into public.rider_wallet_overrides (rider_id, kind, status, reason, requested_by)
  values (p_rider, 'MANUAL_LOCK', 'ACTIVE', btrim(p_reason), me);
  -- A manual lock also ends any temporary unlock.
  update public.rider_wallet_overrides set status = 'ENDED', ended_by = me, ended_at = now()
  where rider_id = p_rider and kind = 'TEMP_UNLOCK' and status in ('PENDING', 'ACTIVE');
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'wallet_locked', 'rider', p_rider::text, jsonb_build_object('reason', btrim(p_reason)));
  return 'ok';
end $$;

-- Release of a manual lock: one person asks, a different person confirms.
create function public.release_rider_lock(p_rider uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.rider_wallet_overrides;
begin
  if not private.is_wallet_approver() then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.rider_wallet_overrides
  where rider_id = p_rider and kind = 'MANUAL_LOCK' and status = 'ACTIVE' for update;
  if not found then return 'not_locked'; end if;
  if o.release_requested_by is null then
    if char_length(btrim(coalesce(p_reason, ''))) < 5 then return 'reason'; end if;
    update public.rider_wallet_overrides set release_requested_by = me, release_reason = btrim(p_reason) where id = o.id;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
    values (me, 'wallet_release_requested', 'rider', p_rider::text, jsonb_build_object('reason', btrim(p_reason)));
    return 'requested';
  end if;
  if o.release_requested_by = me then return 'same_person'; end if;
  update public.rider_wallet_overrides set status = 'ENDED', ended_by = me, ended_at = now() where id = o.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'wallet_lock_released', 'rider', p_rider::text, jsonb_build_object('override', o.id));
  return 'ok';
end $$;

-- What the wallet screen shows: riders at or over the warning line or with an override.
create function public.wallet_watch() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  fin boolean := private.is_wallet_approver();
begin
  if not (fin or private.has_any_role(array['hub_manager']::public.app_role[])) then
    raise exception 'HUB_MANAGER_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(x order by (x ->> 'cash_minor')::bigint desc) from (
      select jsonb_build_object(
        'rider', r.profile_id, 'name', p.full_name, 'node', n.code,
        'cash_minor', private.rider_cash_minor(r.profile_id),
        'status', private.rider_cash_status(r.profile_id),
        'manual_lock', (select jsonb_build_object('reason', o.reason, 'release_requested', o.release_requested_by is not null,
            'release_requested_by_me', o.release_requested_by = me, 'release_reason', o.release_reason)
          from public.rider_wallet_overrides o where o.rider_id = r.profile_id and o.kind = 'MANUAL_LOCK' and o.status = 'ACTIVE'),
        'unlock', (select jsonb_build_object('id', o.id, 'status', o.status, 'reason', o.reason, 'until', o.valid_until,
            'requested_by_me', o.requested_by = me)
          from public.rider_wallet_overrides o where o.rider_id = r.profile_id and o.kind = 'TEMP_UNLOCK'
            and o.status in ('PENDING', 'ACTIVE') and o.valid_until > now() limit 1),
        'unlocks_7d', (select count(*) from public.rider_wallet_overrides o where o.rider_id = r.profile_id
            and o.kind = 'TEMP_UNLOCK' and o.approved_at > now() - interval '7 days')) as x
      from public.riders r
      join public.profiles p on p.id = r.profile_id
      join public.nodes n on n.id = r.home_node_id
      join public.cities c on c.id = n.city_id
      join public.money_settings s on s.country_code = c.country_code
      where r.active and (fin or r.home_node_id in (select private.my_node_ids()))
        and ((fin and private.rider_cash_minor(r.profile_id) > 0)
             or private.rider_cash_minor(r.profile_id) >= s.rider_cash_warn_minor
             or exists (select 1 from public.rider_wallet_overrides o where o.rider_id = r.profile_id
                        and o.status in ('PENDING', 'ACTIVE')))
    ) q), '[]'::jsonb);
end $$;

revoke all on function private.rider_manually_locked(uuid), private.rider_temp_unlock_limit(uuid),
  private.is_rider_hub_manager(uuid), private.is_wallet_approver() from public, anon, authenticated;
revoke all on function public.request_wallet_unlock(uuid, text), public.decide_wallet_unlock(uuid, boolean),
  public.lock_rider_wallet(uuid, text), public.release_rider_lock(uuid, text), public.wallet_watch() from public, anon;
grant execute on function public.request_wallet_unlock(uuid, text), public.decide_wallet_unlock(uuid, boolean),
  public.lock_rider_wallet(uuid, text), public.release_rider_lock(uuid, text), public.wallet_watch() to authenticated;
