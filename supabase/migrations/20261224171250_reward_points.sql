-- T-075 slice 1: rewards for activity (no chance, no paid entry). Points are NOT money: nothing
-- here touches the money ledger. Mirrors packages/domain/src/rewards.ts.
--   * Append-only ledger: rows are never updated or deleted; a take-back is a negative row.
--   * Earn: 10 points to the seller and 10 to the rider when a parcel is DELIVERED; 10 to the
--     rider when a shop delivery (local job) is DELIVERED. RTO parcels earn nothing.
--   * Take back: DELIVERED is final in the parcel state machine, so a return or a delivery found
--     to be false after the fact is taken back by an admin (reverse_parcel_rewards), with a note.
--   * Points expire 12 months after they were earned; a take-back expires with what it cancels.
--   * Level from lifetime points: Bronze 0, Silver 500, Gold 2,000, Platinum 5,000.

create table public.reward_points (
  id            bigint generated always as identity primary key,
  seller_id     uuid references public.sellers (id) on delete restrict,
  rider_id      uuid references public.riders (profile_id) on delete restrict,
  points        int not null check (points <> 0),
  reason        text not null check (reason in ('DELIVERED', 'LOCAL_DELIVERED', 'TAKEN_BACK')),
  parcel_id     uuid references public.parcels (id) on delete restrict,
  local_job_id  uuid references public.local_jobs (id) on delete restrict,
  note          text check (note is null or char_length(note) <= 300),
  created_by    uuid references public.profiles (id),
  earned_at     timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '12 months',
  dedupe_key    text not null unique,
  check ((seller_id is null) <> (rider_id is null)),
  check ((reason = 'TAKEN_BACK') = (points < 0))
);
create index reward_points_seller on public.reward_points (seller_id, earned_at desc) where seller_id is not null;
create index reward_points_rider on public.reward_points (rider_id, earned_at desc) where rider_id is not null;

create function private.reward_points_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'REWARD_POINTS_APPEND_ONLY' using errcode = 'insufficient_privilege';
end $$;
create trigger reward_points_append_only before update or delete on public.reward_points
  for each row execute function private.reward_points_append_only();

alter table public.reward_points enable row level security;
create policy reward_points_read on public.reward_points for select to authenticated using (
  rider_id = (select auth.uid())
  or seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select (id, seller_id, rider_id, points, reason, parcel_id, local_job_id, earned_at, expires_at)
  on public.reward_points to authenticated;

create function private.reward_level(p_lifetime int) returns text
language sql immutable set search_path = '' as $$
  select case when p_lifetime >= 5000 then 'PLATINUM' when p_lifetime >= 2000 then 'GOLD'
              when p_lifetime >= 500 then 'SILVER' else 'BRONZE' end
$$;

create function private.parcels_reward_points() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reward_points (seller_id, points, reason, parcel_id, dedupe_key)
  values (new.seller_id, 10, 'DELIVERED', new.id, 'seller:' || new.id::text)
  on conflict (dedupe_key) do nothing;
  if new.assigned_rider_id is not null then
    insert into public.reward_points (rider_id, points, reason, parcel_id, dedupe_key)
    values (new.assigned_rider_id, 10, 'DELIVERED', new.id, 'rider:' || new.id::text)
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $$;
create trigger parcels_reward_points after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_reward_points();

create function private.local_jobs_reward_points() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.rider_id is not null then
    insert into public.reward_points (rider_id, points, reason, local_job_id, dedupe_key)
    values (new.rider_id, 10, 'LOCAL_DELIVERED', new.id, 'local:' || new.id::text)
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $$;
create trigger local_jobs_reward_points after update of status on public.local_jobs
  for each row when (new.status = 'DELIVERED' and old.status is distinct from 'DELIVERED')
  execute function private.local_jobs_reward_points();

-- Admin: take back the points a delivered parcel earned (a return, or a delivery found false).
-- Returns the number of rows taken back (0 if already taken back or nothing was earned).
create function public.reverse_parcel_rewards(p_awb text, p_note text) returns int
language plpgsql security definer set search_path = '' as $$
declare pid uuid; e public.reward_points; n int := 0;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'NOTE_REQUIRED'; end if;
  select id into pid from public.parcels where awb = upper(btrim(p_awb));
  if pid is null then raise exception 'PARCEL_NOT_FOUND' using errcode = 'no_data_found'; end if;
  for e in select * from public.reward_points where parcel_id = pid and points > 0 loop
    insert into public.reward_points (seller_id, rider_id, points, reason, parcel_id, note, created_by, expires_at, dedupe_key)
    values (e.seller_id, e.rider_id, -e.points, 'TAKEN_BACK', pid, btrim(p_note), (select auth.uid()), e.expires_at,
            'back:' || e.dedupe_key)
    on conflict (dedupe_key) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.reverse_parcel_rewards(text, text) from public, anon;
grant execute on function public.reverse_parcel_rewards(text, text) to authenticated;

-- Seller (p_seller) or rider (no argument): balance, lifetime, level and the last 20 entries.
create function public.my_reward_points(p_seller uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); bal int; life int; recent jsonb;
begin
  if me is null then raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege'; end if;
  if p_seller is not null then
    if p_seller not in (select private.my_seller_ids()) then
      raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
    end if;
  elsif not exists (select 1 from public.riders where profile_id = me) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(sum(points) filter (where expires_at > now()), 0), coalesce(sum(points), 0)
    into bal, life
  from public.reward_points
  where (p_seller is not null and seller_id = p_seller) or (p_seller is null and rider_id = me);
  select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]'::jsonb) into recent from (
    select jsonb_build_object('at', r.earned_at, 'points', r.points, 'reason', r.reason,
             'awb', p.awb, 'job', j.ref, 'expires_at', r.expires_at) x
    from public.reward_points r
    left join public.parcels p on p.id = r.parcel_id
    left join public.local_jobs j on j.id = r.local_job_id
    where (p_seller is not null and r.seller_id = p_seller) or (p_seller is null and r.rider_id = me)
    order by r.earned_at desc, r.id desc limit 20) s;
  return jsonb_build_object('balance', bal, 'lifetime', life, 'level', private.reward_level(life), 'recent', recent);
end $$;
revoke all on function public.my_reward_points(uuid) from public, anon;
grant execute on function public.my_reward_points(uuid) to authenticated;

-- Finance: points outstanding (not money; for planning what rewards will cost later).
create function public.reward_points_outstanding() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  return (select jsonb_build_object(
    'sellers', coalesce(sum(points) filter (where seller_id is not null and expires_at > now()), 0),
    'riders', coalesce(sum(points) filter (where rider_id is not null and expires_at > now()), 0),
    'expiring_30d', coalesce(sum(points) filter (where expires_at > now() and expires_at <= now() + interval '30 days'), 0))
    from public.reward_points);
end $$;
revoke all on function public.reward_points_outstanding() from public, anon;
grant execute on function public.reward_points_outstanding() to authenticated;
