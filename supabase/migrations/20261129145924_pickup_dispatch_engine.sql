-- T-072 / FL-33 part 3: rider presence, automatic offer waves, counter-offers.
-- The wave rules mirror planOfferWaves() in packages/domain/src/dispatch.ts:
--   OFFICIAL: per radius step, up to N exclusive offers to the nearest riders not yet
--             offered alone, then one broadcast to every eligible rider in range.
--   CUSTOMER_OFFER: one broadcast per radius step.
-- supabase/tests/pickup_dispatch.test.sql replays the TS unit-test scenario.

create extension if not exists pg_cron;

-- Which radius step an offer belongs to (needed to know which steps are done).
alter table public.job_offers add column radius_m int not null default 0;
alter table public.job_offers alter column radius_m drop default;

-- ---------------------------------------------------------------------------
-- Rider presence (written by the rider app every ~30 s while on duty)
-- ---------------------------------------------------------------------------
create table public.rider_presence (
  rider_id     uuid primary key references public.riders (profile_id) on delete cascade,
  online       boolean not null default false,
  lat          numeric(9, 6) check (lat between -90 and 90),
  lng          numeric(9, 6) check (lng between -180 and 180),
  accuracy_m   numeric(7, 1),
  recorded_at  timestamptz not null default now()
);

alter table public.rider_presence enable row level security;
grant select on public.rider_presence to authenticated;
create policy rider_presence_read on public.rider_presence for select to authenticated using (
  rider_id = (select auth.uid())
  or rider_id in (select r.profile_id from public.riders r where r.home_node_id in (select private.my_node_ids()))
  or (select private.is_admin())
);

create function public.rider_heartbeat(p_online boolean, p_lat numeric, p_lng numeric, p_accuracy_m numeric)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.riders r where r.profile_id = me and r.active) then
    raise exception 'NOT_AN_ACTIVE_RIDER' using errcode = 'insufficient_privilege';
  end if;
  insert into public.rider_presence (rider_id, online, lat, lng, accuracy_m, recorded_at)
  values (me, p_online, p_lat, p_lng, p_accuracy_m, now())
  on conflict (rider_id) do update
    set online = excluded.online, lat = excluded.lat, lng = excluded.lng,
        accuracy_m = excluded.accuracy_m, recorded_at = excluded.recorded_at;
end $$;
revoke all on function public.rider_heartbeat(boolean, numeric, numeric, numeric) from public, anon;
grant execute on function public.rider_heartbeat(boolean, numeric, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (same numbers as the TypeScript domain package)
-- ---------------------------------------------------------------------------
create function private.distance_m(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns double precision
language sql immutable strict set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians((lat2 - lat1)::double precision) / 2), 2)
    + cos(radians(lat1::double precision)) * cos(radians(lat2::double precision))
      * power(sin(radians((lng2 - lng1)::double precision) / 2), 2)
  )));
$$;

create function private.vehicle_max_grams(vehicle text) returns int
language sql immutable strict set search_path = '' as $$
  select case vehicle
    when 'on_foot' then 5000 when 'bicycle' then 10000 when 'public_transport' then 10000
    when 'motorcycle' then 25000 when 'car' then 60000 when 'van' then 100000 else 0 end;
$$;

-- Banker's rounding of amount * bps / 10000 (matches percentOf in money.ts).
create function private.percent_of_minor(amount bigint, bps int) returns bigint
language sql immutable strict set search_path = '' as $$
  select case
    when (amount * bps) % 10000 * 2 < 10000 then (amount * bps) / 10000
    when (amount * bps) % 10000 * 2 > 10000 then (amount * bps) / 10000 + 1
    when ((amount * bps) / 10000) % 2 = 0 then (amount * bps) / 10000
    else (amount * bps) / 10000 + 1 end;
$$;

-- Eligible riders for a request within a radius, nearest first.
create function private.eligible_riders(p_request_id uuid, p_radius_m int)
returns table (rider_id uuid, distance_m int)
language sql stable security definer set search_path = '' as $$
  with req as (
    select r.*, s.max_location_age_s, s.max_open_jobs
    from public.pickup_requests r
    join public.dispatch_settings s on s.country_code = r.country_code
    where r.id = p_request_id
  ),
  cand as (
    select rd.profile_id as rider_id,
           private.distance_m(req.pickup_lat, req.pickup_lng, p.lat, p.lng) as d,
           (select count(*) from public.pickup_requests a
             where a.rider_id = rd.profile_id and a.status = 'ASSIGNED') as open_jobs
    from req
    join public.riders rd on rd.active
    join public.rider_presence p on p.rider_id = rd.profile_id
    where p.online
      and p.lat is not null
      and p.recorded_at > now() - make_interval(secs => req.max_location_age_s)
      and req.weight_grams <= private.vehicle_max_grams(rd.vehicle)
  )
  select c.rider_id, round(c.d)::int
  from cand c, req
  where c.d <= p_radius_m and c.open_jobs < req.max_open_jobs
  order by c.d, c.open_jobs;
$$;

-- ---------------------------------------------------------------------------
-- One dispatch step for one request. Returns the number of offers created.
-- ---------------------------------------------------------------------------
create function private.dispatch_next_wave(p_request_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  req public.pickup_requests%rowtype;
  s public.dispatch_settings%rowtype;
  radius int;
  next_wave int;
  fresh uuid;
  fresh_dist int;
  earning bigint;
  created int := 0;
begin
  select * into req from public.pickup_requests where id = p_request_id for update;
  if not found or req.status <> 'SEARCHING' then return 0; end if;
  select * into s from public.dispatch_settings where country_code = req.country_code;

  if req.expires_at <= now() then
    update public.pickup_requests set status = 'EXPIRED' where id = req.id;
    update public.job_offers set response = 'EXPIRED', responded_at = now()
      where request_id = req.id and response in ('PENDING', 'COUNTERED');
    return 0;
  end if;

  update public.job_offers set response = 'EXPIRED', responded_at = now()
  where request_id = req.id and response = 'PENDING' and expires_at <= now();

  -- an offer is still live: wait for it
  if exists (select 1 from public.job_offers
             where request_id = req.id and response in ('PENDING', 'COUNTERED')
               and expires_at > now()) then
    return 0;
  end if;

  earning := coalesce(req.offered_price_minor, req.official_price_minor)
             - private.percent_of_minor(coalesce(req.offered_price_minor, req.official_price_minor), req.commission_bps);
  select coalesce(max(wave), 0) + 1 into next_wave from public.job_offers where request_id = req.id;

  foreach radius in array s.radius_steps_m loop
    -- this radius already had its broadcast
    continue when exists (select 1 from public.job_offers
                          where request_id = req.id and radius_m = radius and not exclusive);

    continue when not exists (select 1 from private.eligible_riders(req.id, radius));

    if req.pricing_mode = 'OFFICIAL'
       and (select count(*) from public.job_offers
            where request_id = req.id and radius_m = radius and exclusive) < s.nearest_first_rounds then
      select e.rider_id, e.distance_m into fresh, fresh_dist
      from private.eligible_riders(req.id, radius) e
      where e.rider_id not in (select o.rider_id from public.job_offers o
                               where o.request_id = req.id and o.exclusive)
      limit 1;
      if fresh is not null then
        insert into public.job_offers (request_id, rider_id, wave, exclusive, radius_m, distance_m,
                                       rider_earning_minor, expires_at)
        values (req.id, fresh, next_wave, true, radius, fresh_dist, earning,
                now() + make_interval(secs => s.round_seconds));
        return 1;
      end if;
    end if;

    insert into public.job_offers (request_id, rider_id, wave, exclusive, radius_m, distance_m,
                                   rider_earning_minor, expires_at)
    select req.id, e.rider_id, next_wave, false, radius, e.distance_m, earning,
           now() + make_interval(secs => s.round_seconds * 4)
    from private.eligible_riders(req.id, radius) e;
    get diagnostics created = row_count;
    return created;
  end loop;

  return 0;  -- every radius tried; wait for riders or for expiry
end $$;

-- Run one step for every searching request; scheduled every 10 seconds.
create function private.dispatch_tick() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  total int := 0;
begin
  for r in select id from public.pickup_requests where status = 'SEARCHING' order by created_at loop
    total := total + private.dispatch_next_wave(r.id);
  end loop;
  return total;
end $$;

revoke all on function private.dispatch_next_wave(uuid), private.dispatch_tick(),
  private.eligible_riders(uuid, int) from public, anon, authenticated;

select cron.schedule('pickup-dispatch-tick', '10 seconds', 'select private.dispatch_tick()');

-- ---------------------------------------------------------------------------
-- Counter-offers (customer-offer mode only): rider proposes once, requester decides.
-- ---------------------------------------------------------------------------
create function public.counter_pickup_job(p_request_id uuid, p_price_minor bigint)
returns public.job_offers
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  req public.pickup_requests%rowtype;
  s public.dispatch_settings%rowtype;
  o public.job_offers%rowtype;
begin
  select * into req from public.pickup_requests where id = p_request_id;
  if not found or req.status <> 'SEARCHING' then
    raise exception 'JOB_NOT_AVAILABLE' using errcode = 'serialization_failure';
  end if;
  if req.pricing_mode <> 'CUSTOMER_OFFER' then
    raise exception 'COUNTER_NOT_ALLOWED_FOR_OFFICIAL_RATE' using errcode = 'check_violation';
  end if;
  select * into s from public.dispatch_settings where country_code = req.country_code;
  if p_price_minor < private.percent_of_minor(req.official_price_minor, s.offer_floor_bps)
     or p_price_minor > private.percent_of_minor(req.official_price_minor, s.offer_cap_bps) then
    raise exception 'COUNTER_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.job_offers
             where request_id = req.id and rider_id = me and counter_price_minor is not null) then
    raise exception 'ONLY_ONE_COUNTER_ALLOWED' using errcode = 'check_violation';
  end if;

  update public.job_offers
  set response = 'COUNTERED', counter_price_minor = p_price_minor, responded_at = now(),
      expires_at = now() + make_interval(secs => s.counter_window_s)
  where id = (select id from public.job_offers
              where request_id = req.id and rider_id = me and response = 'PENDING'
                and expires_at > now()
              order by wave desc limit 1)
  returning * into o;
  if not found then
    raise exception 'NO_ACTIVE_OFFER' using errcode = 'insufficient_privilege';
  end if;
  return o;
end $$;

create function public.accept_counter_offer(p_offer_id uuid)
returns public.pickup_requests
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.job_offers%rowtype;
  result public.pickup_requests%rowtype;
begin
  select * into o from public.job_offers where id = p_offer_id;
  if not found or o.response <> 'COUNTERED' or o.expires_at <= now() then
    raise exception 'COUNTER_NOT_AVAILABLE' using errcode = 'serialization_failure';
  end if;

  update public.pickup_requests r
  set status = 'ASSIGNED', rider_id = o.rider_id, assigned_at = now(),
      agreed_price_minor = o.counter_price_minor
  where r.id = o.request_id and r.requester_id = me and r.status = 'SEARCHING'
  returning * into result;
  if not found then
    raise exception 'JOB_NOT_AVAILABLE' using errcode = 'serialization_failure';
  end if;

  update public.job_offers set response = 'ACCEPTED', responded_at = now() where id = o.id;
  update public.job_offers set response = 'WITHDRAWN', responded_at = now()
  where request_id = o.request_id and id <> o.id and response in ('PENDING', 'COUNTERED');
  return result;
end $$;

-- Requesters see counter-offers made on their own requests (price and rider only).
create policy job_offers_requester_counters on public.job_offers for select to authenticated using (
  response = 'COUNTERED'
  and request_id in (select r.id from public.pickup_requests r where r.requester_id = (select auth.uid()))
);

revoke all on function public.counter_pickup_job(uuid, bigint), public.accept_counter_offer(uuid) from public, anon;
grant execute on function public.counter_pickup_job(uuid, bigint), public.accept_counter_offer(uuid) to authenticated;
