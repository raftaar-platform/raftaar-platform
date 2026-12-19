-- T-148 (FL-29, ADR 0030): on-demand local delivery — a shop asks for a rider now and the parcel
-- goes straight to the buyer in the same city. Founder decisions 19 Dec 2026:
--   * price before tax: Rs 150 for the first 3 km, then Rs 30 per started km, up to 15 km
--     (road distance = straight line x 1.3);
--   * the rider keeps 80% of the fee;
--   * offers go to the 3 nearest free riders within 5 km of the shop for 45 seconds, then the next 3;
--     the search stops after 10 minutes.
-- Same numbers as packages/domain/src/local-delivery.ts.
-- Money on delivery (one journal): seller is charged fee + tax (SELLER_PAYABLE +), Raftaar keeps 20%
-- (DELIVERY_REVENUE -), the rider earns 80% (RIDER_EARNINGS -), tax to TAX_PAYABLE (-);
-- No cash on delivery in phase 1. The charge is taken from the seller's next payout.

create type public.local_job_status as enum ('SEARCHING', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED', 'EXPIRED');

create table public.local_jobs (
  id               uuid primary key default gen_random_uuid(),
  ref              text not null unique,
  seller_id        uuid not null references public.sellers (id),
  requested_by     uuid not null references public.profiles (id),
  city_id          uuid not null references public.cities (id),
  pickup_address   text not null check (char_length(btrim(pickup_address)) between 5 and 300),
  pickup_lat       numeric(9, 6) not null check (pickup_lat between -90 and 90),
  pickup_lng       numeric(9, 6) not null check (pickup_lng between -180 and 180),
  drop_address     text not null check (char_length(btrim(drop_address)) between 5 and 300),
  drop_lat         numeric(9, 6) not null check (drop_lat between -90 and 90),
  drop_lng         numeric(9, 6) not null check (drop_lng between -180 and 180),
  receiver_name    text not null check (char_length(btrim(receiver_name)) between 2 and 80),
  receiver_phone   text not null check (receiver_phone ~ '^\+[1-9][0-9]{7,14}$'),
  weight_grams     int not null check (weight_grams between 1 and 10000),
  -- Phase 1 has no cash on delivery: the buyer pays the shop. COD needs its own cash rules first.
  cod_amount_minor bigint not null default 0 check (cod_amount_minor = 0),
  currency         char(3) not null default 'PKR',
  distance_m       int not null check (distance_m between 100 and 15000),
  fee_minor        bigint not null check (fee_minor > 0),
  tax_minor        bigint not null default 0 check (tax_minor >= 0),
  rider_earning_minor bigint not null check (rider_earning_minor > 0),
  status           public.local_job_status not null default 'SEARCHING',
  rider_id         uuid references public.riders (profile_id),
  assigned_at      timestamptz,
  picked_up_at     timestamptz,
  delivered_at     timestamptz,
  delivered_lat    numeric(9, 6),
  delivered_lng    numeric(9, 6),
  cancelled_reason text,
  search_until     timestamptz not null,
  journal_id       bigint references public.journals (id),
  payout_id        uuid references public.payouts (id),
  created_at       timestamptz not null default now(),
  constraint assigned_has_rider check (status in ('SEARCHING', 'CANCELLED', 'EXPIRED') or rider_id is not null),
  constraint delivered_has_proof check (status <> 'DELIVERED' or (delivered_at is not null and journal_id is not null))
);
-- The buyer's handover code is kept apart so the rider cannot read it.
create table private.local_job_codes (
  job_id uuid primary key references public.local_jobs (id) on delete cascade,
  code   text not null check (code ~ '^[0-9]{4}$')
);

create index local_jobs_searching_idx on public.local_jobs (created_at) where status = 'SEARCHING';
create index local_jobs_rider_idx on public.local_jobs (rider_id, status);
create sequence private.local_job_seq;

create table public.local_job_offers (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.local_jobs (id) on delete cascade,
  rider_id    uuid not null references public.riders (profile_id),
  wave        int not null check (wave >= 1),
  distance_m  int not null,
  offered_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  response    text not null default 'PENDING' check (response in ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'TAKEN')),
  responded_at timestamptz,
  unique (job_id, rider_id)
);
create index local_job_offers_rider_idx on public.local_job_offers (rider_id) where response = 'PENDING';

alter table public.local_jobs enable row level security;
alter table public.local_job_offers enable row level security;
grant select on public.local_jobs, public.local_job_offers to authenticated;
create policy local_jobs_read on public.local_jobs for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or rider_id = (select auth.uid())
  or (select private.is_admin()));
create policy local_job_offers_read on public.local_job_offers for select to authenticated using (
  rider_id = (select auth.uid()) or (select private.is_admin()));

-- Price in SQL (same as quoteLocal).
create function private.local_quote(p_from_lat numeric, p_from_lng numeric, p_to_lat numeric, p_to_lng numeric)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  d int := ceil(private.distance_m(p_from_lat, p_from_lng, p_to_lat, p_to_lng) * 1.3);
  extra int;
  fee bigint;
begin
  if d < 100 then return jsonb_build_object('ok', false, 'code', 'TOO_CLOSE'); end if;
  if d > 15000 then return jsonb_build_object('ok', false, 'code', 'TOO_FAR'); end if;
  extra := greatest(0, ceil((d - 3000) / 1000.0)::int);
  fee := 15000 + extra * 3000;
  return jsonb_build_object('ok', true, 'distance_m', d, 'fee_minor', fee,
    'rider_earning_minor', private.percent_of_minor(fee, 8000));
end $$;

create function private.province_tax_bps(p_city uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select t.rate_bps from public.tax_rules t join public.cities c on c.id = p_city
    where t.country_code = c.country_code and (t.province = c.province or t.province is null)
      and t.effective_from <= current_date and (t.effective_to is null or t.effective_to > current_date)
    order by (t.province is not null) desc, t.effective_from desc limit 1), 0);
$$;

-- Public quote for the shop screen.
create function public.quote_local_delivery(p_from_lat numeric, p_from_lng numeric, p_to_lat numeric, p_to_lng numeric)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.local_quote(p_from_lat, p_from_lng, p_to_lat, p_to_lng);
$$;

-- Shop asks for a rider now.
create function public.request_local_delivery(
  p_seller uuid, p_city uuid, p_pickup_address text, p_pickup_lat numeric, p_pickup_lng numeric,
  p_drop_address text, p_drop_lat numeric, p_drop_lng numeric, p_receiver_name text, p_receiver_phone text,
  p_weight_grams int, p_cod_minor bigint
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  q jsonb;
  tax bigint;
  j public.local_jobs;
begin
  if not exists (select 1 from public.role_assignments ra join public.sellers s on s.id = ra.seller_id
                 where ra.profile_id = me and ra.seller_id = p_seller and ra.revoked_at is null
                   and ra.role in ('seller_owner', 'seller_staff') and s.status = 'active') then
    raise exception 'ACTIVE_SELLER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.cities where id = p_city and active) then
    raise exception 'CITY_NOT_SERVED' using errcode = 'check_violation';
  end if;
  if coalesce(p_cod_minor, 0) <> 0 then
    raise exception 'NO_COD_YET' using errcode = 'check_violation';
  end if;
  q := private.local_quote(p_pickup_lat, p_pickup_lng, p_drop_lat, p_drop_lng);
  if not (q ->> 'ok')::boolean then
    raise exception '%', q ->> 'code' using errcode = 'check_violation';
  end if;
  tax := private.percent_of_minor((q ->> 'fee_minor')::bigint, private.province_tax_bps(p_city));
  insert into public.local_jobs (ref, seller_id, requested_by, city_id, pickup_address, pickup_lat, pickup_lng,
    drop_address, drop_lat, drop_lng, receiver_name, receiver_phone, weight_grams, cod_amount_minor,
    distance_m, fee_minor, tax_minor, rider_earning_minor, search_until)
  values ('RXL-' || lpad(nextval('private.local_job_seq')::text, 6, '0'), p_seller, me, p_city,
    btrim(p_pickup_address), p_pickup_lat, p_pickup_lng, btrim(p_drop_address), p_drop_lat, p_drop_lng,
    btrim(p_receiver_name), btrim(p_receiver_phone), p_weight_grams, coalesce(p_cod_minor, 0),
    (q ->> 'distance_m')::int, (q ->> 'fee_minor')::bigint, tax, (q ->> 'rider_earning_minor')::bigint,
    now() + interval '10 minutes')
  returning * into j;
  insert into private.local_job_codes (job_id, code) values (j.id, lpad((floor(random() * 10000))::int::text, 4, '0'));
  perform private.local_next_wave(j.id);
  return jsonb_build_object('id', j.id, 'ref', j.ref, 'fee_minor', j.fee_minor, 'tax_minor', j.tax_minor,
    'distance_m', j.distance_m, 'handover_code', (select code from private.local_job_codes where job_id = j.id));
end $$;

-- Next wave: the 3 nearest free riders within 5 km not offered yet (online in the last 2 minutes,
-- not cash-locked, no job in hand, vehicle can carry the weight).
create function private.local_next_wave(p_job uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  j public.local_jobs;
  w int;
  n int;
begin
  select * into j from public.local_jobs where id = p_job for update;
  if j.status <> 'SEARCHING' then return 0; end if;
  update public.local_job_offers set response = 'EXPIRED', responded_at = now()
  where job_id = j.id and response = 'PENDING' and expires_at <= now();
  if exists (select 1 from public.local_job_offers where job_id = j.id and response = 'PENDING') then return 0; end if;
  if j.search_until <= now() then
    update public.local_jobs set status = 'EXPIRED' where id = j.id;
    return 0;
  end if;
  select coalesce(max(wave), 0) + 1 into w from public.local_job_offers where job_id = j.id;
  insert into public.local_job_offers (job_id, rider_id, wave, distance_m, expires_at)
  select j.id, c.rider_id, w, c.d, now() + interval '45 seconds'
  from (
    select p.rider_id, private.distance_m(j.pickup_lat, j.pickup_lng, p.lat, p.lng)::int as d
    from public.rider_presence p join public.riders r on r.profile_id = p.rider_id
    where p.online and p.lat is not null and p.recorded_at > now() - interval '2 minutes' and r.active
      and private.vehicle_max_grams(r.vehicle::text) >= j.weight_grams
      and coalesce(private.rider_cash_status(r.profile_id), 'OK') <> 'LOCKED'
      and not exists (select 1 from public.local_jobs x where x.rider_id = r.profile_id and x.status in ('ASSIGNED', 'PICKED_UP'))
      and not exists (select 1 from public.local_job_offers o where o.job_id = j.id and o.rider_id = r.profile_id)
  ) c
  where c.d <= 5000
  order by c.d, c.rider_id
  limit 3;
  get diagnostics n = row_count;
  return n;
end $$;

create function private.local_dispatch_tick() returns int
language plpgsql security definer set search_path = '' as $$
declare
  jid uuid;
  n int := 0;
begin
  for jid in select id from public.local_jobs where status = 'SEARCHING' order by created_at loop
    n := n + private.local_next_wave(jid);
  end loop;
  return n;
end $$;
select cron.schedule('local-dispatch-tick', '10 seconds', 'select private.local_dispatch_tick()');

-- Rider answers an offer; the first to accept gets the job.
create function public.respond_local_offer(p_offer uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  o public.local_job_offers;
  j public.local_jobs;
begin
  select * into o from public.local_job_offers where id = p_offer and rider_id = me for update;
  if not found then return 'not_found'; end if;
  if o.response <> 'PENDING' then return o.response::text; end if;
  if o.expires_at <= now() then
    update public.local_job_offers set response = 'EXPIRED', responded_at = now() where id = o.id;
    return 'expired';
  end if;
  if not p_accept then
    update public.local_job_offers set response = 'DECLINED', responded_at = now() where id = o.id;
    perform private.local_next_wave(o.job_id);
    return 'declined';
  end if;
  select * into j from public.local_jobs where id = o.job_id for update;
  if j.status <> 'SEARCHING' then
    update public.local_job_offers set response = 'TAKEN', responded_at = now() where id = o.id;
    return 'taken';
  end if;
  if exists (select 1 from public.local_jobs x where x.rider_id = me and x.status in ('ASSIGNED', 'PICKED_UP')) then
    return 'busy';
  end if;
  update public.local_jobs set status = 'ASSIGNED', rider_id = me, assigned_at = now() where id = j.id;
  update public.local_job_offers set response = 'ACCEPTED', responded_at = now() where id = o.id;
  update public.local_job_offers set response = 'TAKEN', responded_at = now()
  where job_id = j.id and id <> o.id and response = 'PENDING';
  return 'ok';
end $$;

create function public.local_job_picked_up(p_job uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.local_jobs set status = 'PICKED_UP', picked_up_at = now()
  where id = p_job and rider_id = (select auth.uid()) and status = 'ASSIGNED';
  return case when found then 'ok' else 'not_yours' end;
end $$;

-- Delivery: the buyer gives the 4-digit code from the shop; money is posted in one journal.
create function public.local_job_delivered(p_job uuid, p_code text, p_lat numeric, p_lng numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  j public.local_jobs;
  jid bigint;
  entries jsonb;
begin
  select * into j from public.local_jobs where id = p_job and rider_id = me for update;
  if not found then return 'not_yours'; end if;
  if j.status <> 'PICKED_UP' then return 'not_picked_up'; end if;
  if coalesce(p_code, '') <> (select code from private.local_job_codes where job_id = j.id) then return 'wrong_code'; end if;
  if p_lat is null or p_lng is null then return 'location'; end if;
  if private.distance_m(p_lat, p_lng, j.drop_lat, j.drop_lng) > 500 then return 'too_far_from_drop'; end if;
  entries := jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', j.currency, p_seller => j.seller_id),
                       'amount', j.fee_minor + j.tax_minor),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', j.currency),
                       'amount', -(j.fee_minor - j.rider_earning_minor)),
    jsonb_build_object('account', private.ledger_account('RIDER_EARNINGS', j.currency, p_rider => me),
                       'amount', -j.rider_earning_minor));
  if j.tax_minor > 0 then
    entries := entries || jsonb_build_array(jsonb_build_object(
      'account', private.ledger_account('TAX_PAYABLE', j.currency), 'amount', -j.tax_minor));
  end if;
  jid := private.post_journal('local_delivery', j.currency, entries, null, j.ref, 'On-demand local delivery',
    'local_delivery:' || j.id::text);
  update public.local_jobs set status = 'DELIVERED', delivered_at = now(), delivered_lat = p_lat, delivered_lng = p_lng,
    journal_id = jid
  where id = j.id;
  return 'ok';
end $$;

-- The shop sees the code again (to tell the buyer).
create function public.local_job_code(p_job uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.code from private.local_job_codes c join public.local_jobs j on j.id = c.job_id
  where j.id = p_job and j.seller_id in (select private.my_seller_ids());
$$;

-- The shop may cancel while no rider has picked the parcel up.
create function public.cancel_local_job(p_job uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.local_jobs set status = 'CANCELLED', cancelled_reason = left(btrim(coalesce(p_reason, '')), 300)
  where id = p_job and status in ('SEARCHING', 'ASSIGNED') and seller_id in (select private.my_seller_ids());
  if not found then return 'cannot_cancel'; end if;
  update public.local_job_offers set response = 'TAKEN', responded_at = now() where job_id = p_job and response = 'PENDING';
  return 'ok';
end $$;

-- What the rider app shows: pending offers (with the job's addresses and earning) and the job in hand.
create function public.rider_local_feed() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'job_id', j.id, 'ref', j.ref,
        'expires_at', o.expires_at, 'distance_m', o.distance_m, 'pickup', j.pickup_address, 'drop', j.drop_address,
        'trip_m', j.distance_m, 'earning_minor', j.rider_earning_minor) order by o.offered_at)
      from public.local_job_offers o join public.local_jobs j on j.id = o.job_id
      where o.rider_id = (select auth.uid()) and o.response = 'PENDING' and o.expires_at > now()
        and j.status = 'SEARCHING'), '[]'::jsonb),
    'job', (select to_jsonb(j) from public.local_jobs j
      where j.rider_id = (select auth.uid()) and j.status in ('ASSIGNED', 'PICKED_UP') limit 1));
$$;

-- Delivered on-demand charges come off the seller's next payout (same T-032 rules otherwise).
create or replace function private.make_seller_payout(p_seller uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  cfg public.money_settings%rowtype;
  items bigint;
  comps bigint;
  locals bigint;
  cur char(3);
  p public.payouts%rowtype;
begin
  select * into s from public.sellers where id = p_seller for update;
  if s.id is null then raise exception 'SELLER_NOT_FOUND'; end if;
  if s.payout_hold_until is not null and s.payout_hold_until > now() then return null; end if;
  select * into cfg from public.money_settings where country_code = s.country_code;
  select c.currency into cur from public.countries c where c.code = s.country_code;
  select coalesce(sum(i.amount_minor), 0) into items from private.payable_items(p_seller) i;
  select coalesce(sum(c.amount_minor), 0) into comps from public.dispute_compensations c
  where c.seller_id = p_seller and c.status = 'POSTED' and c.payout_id is null and c.currency = cur;
  select coalesce(sum(l.fee_minor + l.tax_minor), 0) into locals from public.local_jobs l
  where l.seller_id = p_seller and l.status = 'DELIVERED' and l.payout_id is null and l.currency = cur;
  if items + comps - locals <= 0 or items + comps - locals < cfg.payout_min_minor then return null; end if;
  insert into public.payouts (seller_id, payout_account_id, currency, amount_minor, due_by)
  values (p_seller,
          (select a.id from public.seller_payout_accounts a where a.seller_id = p_seller and a.is_default limit 1),
          cur, items + comps - locals, now() + make_interval(hours => cfg.payout_target_hours))
  returning * into p;
  insert into public.payout_items (payout_id, parcel_id, amount_minor)
  select p.id, i.parcel_id, i.amount_minor from private.payable_items(p_seller) i;
  update public.dispute_compensations set payout_id = p.id
  where seller_id = p_seller and status = 'POSTED' and payout_id is null and currency = cur;
  update public.local_jobs set payout_id = p.id
  where seller_id = p_seller and status = 'DELIVERED' and payout_id is null and currency = cur;
  return p;
end $$;

create or replace function private.payouts_release_compensations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
    update public.dispute_compensations set payout_id = null where payout_id = new.id;
    update public.local_jobs set payout_id = null where payout_id = new.id;
  end if;
  return new;
end $$;

revoke all on function private.local_quote(numeric, numeric, numeric, numeric), private.province_tax_bps(uuid),
  private.local_next_wave(uuid), private.local_dispatch_tick() from public, anon, authenticated;
revoke all on function public.quote_local_delivery(numeric, numeric, numeric, numeric),
  public.request_local_delivery(uuid, uuid, text, numeric, numeric, text, numeric, numeric, text, text, int, bigint),
  public.respond_local_offer(uuid, boolean), public.local_job_picked_up(uuid), public.local_job_code(uuid), public.rider_local_feed(),
  public.local_job_delivered(uuid, text, numeric, numeric), public.cancel_local_job(uuid, text) from public, anon;
grant execute on function public.quote_local_delivery(numeric, numeric, numeric, numeric),
  public.request_local_delivery(uuid, uuid, text, numeric, numeric, text, numeric, numeric, text, text, int, bigint),
  public.respond_local_offer(uuid, boolean), public.local_job_picked_up(uuid), public.local_job_code(uuid), public.rider_local_feed(),
  public.local_job_delivered(uuid, text, numeric, numeric), public.cancel_local_job(uuid, text) to authenticated;
