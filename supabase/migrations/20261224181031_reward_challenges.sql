-- T-075 slice 2: badges, weekly streaks and challenges (activity only; points are NOT money).
-- Mirrors packages/domain/src/reward-badges.ts.
--   * Badges and streaks are display only: my_reward_activity() returns the counts they are
--     worked out from (delivered all time, last 7 days, RTO last 7 days, rating, deliveries per
--     week for 26 weeks). They never add points.
--   * Challenges: an admin sets a date range (Pakistan days), a target of delivered parcels and
--     bonus points, for sellers or for riders. Reaching the target inside the range adds the bonus
--     once, as a CHALLENGE row in the append-only reward_points ledger (hourly job).

create table public.reward_challenges (
  id            uuid primary key default gen_random_uuid(),
  audience      text not null check (audience in ('SELLER', 'RIDER')),
  title_en      text not null check (char_length(btrim(title_en)) between 3 and 80),
  title_ur      text not null check (char_length(btrim(title_ur)) between 3 and 80),
  target        int not null check (target between 1 and 10000),
  bonus_points  int not null check (bonus_points between 1 and 5000),
  starts_on     date not null,
  ends_on       date not null,
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  cancelled_at  timestamptz,
  check (ends_on >= starts_on and ends_on - starts_on <= 92)
);
alter table public.reward_challenges enable row level security;
-- No direct access: read and write through the functions below.

alter table public.reward_points add column challenge_id uuid references public.reward_challenges (id) on delete restrict;
alter table public.reward_points drop constraint reward_points_reason_check;
alter table public.reward_points add constraint reward_points_reason_check
  check (reason in ('DELIVERED', 'LOCAL_DELIVERED', 'TAKEN_BACK', 'CHALLENGE'));
grant select (challenge_id) on public.reward_points to authenticated;

create function private.pk_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Karachi')::date $$;

-- Delivered parcels for one seller or one rider between two Pakistan days (inclusive).
create function private.delivered_between(p_seller uuid, p_rider uuid, p_from date, p_to date) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.parcels
  where state = 'DELIVERED' and delivered_at is not null
    and ((p_seller is not null and seller_id = p_seller) or (p_rider is not null and assigned_rider_id = p_rider))
    and (delivered_at at time zone 'Asia/Karachi')::date between p_from and p_to
$$;

-- Hourly: add each challenge's bonus once to everyone who reached the target inside the range.
create function private.award_reward_challenges() returns int
language plpgsql security definer set search_path = '' as $$
declare c public.reward_challenges; n int := 0; k int;
begin
  for c in select * from public.reward_challenges
           where cancelled_at is null and starts_on <= private.pk_today() and ends_on >= private.pk_today() - 2 loop
    if c.audience = 'SELLER' then
      insert into public.reward_points (seller_id, points, reason, challenge_id, note, dedupe_key)
      select p.seller_id, c.bonus_points, 'CHALLENGE', c.id, left(c.title_en, 300), 'challenge:' || c.id || ':' || p.seller_id
      from public.parcels p
      where p.state = 'DELIVERED' and p.delivered_at is not null
        and (p.delivered_at at time zone 'Asia/Karachi')::date between c.starts_on and c.ends_on
      group by p.seller_id having count(*) >= c.target
      on conflict (dedupe_key) do nothing;
    else
      insert into public.reward_points (rider_id, points, reason, challenge_id, note, dedupe_key)
      select p.assigned_rider_id, c.bonus_points, 'CHALLENGE', c.id, left(c.title_en, 300), 'challenge:' || c.id || ':' || p.assigned_rider_id
      from public.parcels p
      where p.state = 'DELIVERED' and p.delivered_at is not null and p.assigned_rider_id is not null
        and (p.delivered_at at time zone 'Asia/Karachi')::date between c.starts_on and c.ends_on
        and exists (select 1 from public.riders r where r.profile_id = p.assigned_rider_id)
      group by p.assigned_rider_id having count(*) >= c.target
      on conflict (dedupe_key) do nothing;
    end if;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end $$;
revoke all on function private.award_reward_challenges(), private.delivered_between(uuid, uuid, date, date),
  private.pk_today() from public, anon, authenticated;
select cron.schedule('reward-challenges', '7 * * * *', 'select private.award_reward_challenges()');

-- Admin: create and cancel challenges; list them with how many earned the bonus.
create function public.create_reward_challenge(p_audience text, p_title_en text, p_title_ur text,
  p_target int, p_bonus int, p_starts date, p_ends date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if p_ends < private.pk_today() then raise exception 'ENDS_IN_PAST'; end if;
  insert into public.reward_challenges (audience, title_en, title_ur, target, bonus_points, starts_on, ends_on, created_by)
  values (upper(p_audience), btrim(p_title_en), btrim(p_title_ur), p_target, p_bonus, p_starts, p_ends, (select auth.uid()))
  returning id into cid;
  return cid;
end $$;

create function public.cancel_reward_challenge(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  update public.reward_challenges set cancelled_at = now() where id = p_id and cancelled_at is null;
  return found;
end $$;

create function public.admin_reward_challenges() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'audience', c.audience, 'title_en', c.title_en, 'title_ur', c.title_ur,
      'target', c.target, 'bonus', c.bonus_points, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
      'cancelled', c.cancelled_at is not null,
      'winners', (select count(*) from public.reward_points r where r.challenge_id = c.id),
      'points', (select coalesce(sum(points), 0) from public.reward_points r where r.challenge_id = c.id))
    order by c.starts_on desc, c.created_at desc), '[]'::jsonb)
    from public.reward_challenges c);
end $$;

-- Seller (p_seller) or rider (no argument): the counts badges and streaks come from, and the
-- challenges that are open, upcoming, or ended in the last 14 days, with progress.
create function public.my_reward_activity(p_seller uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); today date := private.pk_today(); aud text;
  s uuid; r uuid; total int; d7 int; rto7 int; weeks jsonb; ch jsonb; rating jsonb;
begin
  if me is null then raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege'; end if;
  if p_seller is not null then
    if p_seller not in (select private.my_seller_ids()) then
      raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
    end if;
    s := p_seller; aud := 'SELLER';
  elsif exists (select 1 from public.riders where profile_id = me) then
    r := me; aud := 'RIDER';
  else
    raise exception 'FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  select count(*)::int, count(*) filter (where (delivered_at at time zone 'Asia/Karachi')::date > today - 7)::int
    into total, d7
  from public.parcels
  where state = 'DELIVERED' and delivered_at is not null
    and ((s is not null and seller_id = s) or (r is not null and assigned_rider_id = r));
  select count(*)::int into rto7 from public.parcels
  where s is not null and seller_id = s and state in ('RTO_INITIATED', 'RTO_DELIVERED') and updated_at > now() - interval '7 days';
  select coalesce(jsonb_object_agg(w, n), '{}'::jsonb) into weeks from (
    select date_trunc('week', (delivered_at at time zone 'Asia/Karachi'))::date::text w, count(*) n
    from public.parcels
    where state = 'DELIVERED' and delivered_at > now() - interval '27 weeks'
      and ((s is not null and seller_id = s) or (r is not null and assigned_rider_id = r))
    group by 1) x;
  if r is not null then rating := private.rider_rating(r); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'title_en', c.title_en, 'title_ur', c.title_ur, 'target', c.target, 'bonus', c.bonus_points,
      'starts_on', c.starts_on, 'ends_on', c.ends_on,
      'progress', private.delivered_between(s, r, c.starts_on, least(c.ends_on, today)),
      'awarded', exists (select 1 from public.reward_points rp where rp.challenge_id = c.id
                           and ((s is not null and rp.seller_id = s) or (r is not null and rp.rider_id = r))))
    order by c.ends_on), '[]'::jsonb) into ch
  from public.reward_challenges c
  where c.audience = aud and c.cancelled_at is null and c.ends_on >= today - 14 and c.starts_on <= today + 30;
  return jsonb_build_object('today', today, 'delivered_total', total, 'delivered_7d', d7, 'rto_7d', rto7,
    'rating_average', rating -> 'average', 'weeks', weeks, 'challenges', ch);
end $$;

revoke all on function public.create_reward_challenge(text, text, text, int, int, date, date),
  public.cancel_reward_challenge(uuid), public.admin_reward_challenges(), public.my_reward_activity(uuid) from public, anon;
grant execute on function public.create_reward_challenge(text, text, text, int, int, date, date),
  public.cancel_reward_challenge(uuid), public.admin_reward_challenges(), public.my_reward_activity(uuid) to authenticated;
