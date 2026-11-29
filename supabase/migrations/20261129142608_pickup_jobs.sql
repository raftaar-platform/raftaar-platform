-- T-072 / FL-33: home pickup requests, rider job offers and the atomic accept.
-- Pricing rules mirror packages/domain/src/dispatch.ts (DEFAULT_DISPATCH_CONFIG);
-- the values live here so admins can change them without a release.

create table public.dispatch_settings (
  country_code         char(2) primary key references public.countries (code),
  radius_steps_m       int[]   not null default '{3000,5000,8000}',
  nearest_first_rounds int     not null default 3  check (nearest_first_rounds between 0 and 10),
  round_seconds        int     not null default 30 check (round_seconds between 10 and 300),
  max_location_age_s   int     not null default 120,
  max_open_jobs        int     not null default 3 check (max_open_jobs between 1 and 20),
  offer_floor_bps      int     not null default 7000  check (offer_floor_bps between 1000 and 10000),
  offer_cap_bps        int     not null default 20000 check (offer_cap_bps between 10000 and 50000),
  commission_bps       int     not null default 1500  check (commission_bps between 0 and 5000),
  counter_window_s     int     not null default 120,
  search_timeout_s     int     not null default 600,
  no_show_minutes      int     not null default 20,
  updated_at           timestamptz not null default now(),
  updated_by           uuid references public.profiles (id)
);
comment on column public.dispatch_settings.offer_floor_bps is
  'Lowest customer offer as basis points of the official rate (7000 = 70%, founder decision 29 Nov 2026).';

insert into public.dispatch_settings (country_code) values ('PK');

create type public.pricing_mode as enum ('OFFICIAL', 'CUSTOMER_OFFER');
create type public.pickup_status as enum ('SEARCHING', 'ASSIGNED', 'PICKED', 'CANCELLED', 'EXPIRED');
create type public.offer_response as enum ('PENDING', 'ACCEPTED', 'DECLINED', 'COUNTERED', 'EXPIRED', 'WITHDRAWN');

create table public.pickup_requests (
  id                    uuid primary key default gen_random_uuid(),
  country_code          char(2) not null references public.countries (code),
  requester_id          uuid not null references public.profiles (id) on delete restrict,
  seller_id             uuid references public.sellers (id) on delete restrict,
  pickup_address        text not null check (length(trim(pickup_address)) >= 5),
  pickup_lat            numeric(9, 6) not null check (pickup_lat between -90 and 90),
  pickup_lng            numeric(9, 6) not null check (pickup_lng between -180 and 180),
  drop_address          text not null check (length(trim(drop_address)) >= 5),
  drop_city_id          uuid not null references public.cities (id),
  weight_grams          int not null check (weight_grams between 1 and 100000),
  cod_amount_minor      bigint not null default 0 check (cod_amount_minor >= 0),
  currency              char(3) not null,
  pricing_mode          public.pricing_mode not null,
  official_price_minor  bigint not null check (official_price_minor > 0),
  offered_price_minor   bigint check (offered_price_minor > 0),
  agreed_price_minor    bigint,
  commission_bps        int not null,
  status                public.pickup_status not null default 'SEARCHING',
  rider_id              uuid references public.riders (profile_id),
  assigned_at           timestamptz,
  parcel_id             uuid references public.parcels (id),
  expires_at            timestamptz not null,
  created_at            timestamptz not null default now(),
  constraint offer_matches_mode check (
    (pricing_mode = 'OFFICIAL' and offered_price_minor is null)
    or (pricing_mode = 'CUSTOMER_OFFER' and offered_price_minor is not null)
  ),
  constraint assigned_has_rider check (
    status in ('SEARCHING', 'CANCELLED', 'EXPIRED')
    or (rider_id is not null and assigned_at is not null and agreed_price_minor is not null)
  )
);
create index pickup_requests_status_idx on public.pickup_requests (status, created_at) where status = 'SEARCHING';
create index pickup_requests_requester_idx on public.pickup_requests (requester_id, created_at desc);
create index pickup_requests_rider_idx on public.pickup_requests (rider_id) where rider_id is not null;

create table public.job_offers (
  id                   uuid primary key default gen_random_uuid(),
  request_id           uuid not null references public.pickup_requests (id) on delete cascade,
  rider_id             uuid not null references public.riders (profile_id),
  wave                 int not null check (wave >= 1),
  exclusive            boolean not null,
  distance_m           int not null check (distance_m >= 0),
  rider_earning_minor  bigint not null,
  offered_at           timestamptz not null default now(),
  expires_at           timestamptz not null,
  response             public.offer_response not null default 'PENDING',
  counter_price_minor  bigint check (counter_price_minor > 0),
  responded_at         timestamptz,
  unique (request_id, rider_id, wave)
);
create index job_offers_rider_pending_idx on public.job_offers (rider_id) where response = 'PENDING';
create index job_offers_request_idx on public.job_offers (request_id);

-- Validate a new request against the country's settings: price range, currency, expiry.
create function private.pickup_requests_before_insert() returns trigger
language plpgsql set search_path = '' as $$
declare
  s public.dispatch_settings%rowtype;
  floor_minor bigint;
  cap_minor bigint;
begin
  select * into s from public.dispatch_settings where country_code = new.country_code;
  if not found then
    raise exception 'Pickup is not enabled for %', new.country_code using errcode = 'check_violation';
  end if;
  select c.currency into new.currency from public.countries c where c.code = new.country_code;
  new.commission_bps := s.commission_bps;
  new.expires_at := coalesce(new.expires_at, now() + make_interval(secs => s.search_timeout_s));
  new.status := 'SEARCHING';
  new.rider_id := null;
  new.agreed_price_minor := null;

  if new.pricing_mode = 'CUSTOMER_OFFER' then
    floor_minor := (new.official_price_minor * s.offer_floor_bps) / 10000;
    cap_minor   := (new.official_price_minor * s.offer_cap_bps) / 10000;
    if new.offered_price_minor < floor_minor then
      raise exception 'OFFER_BELOW_FLOOR: minimum is % minor units', floor_minor
        using errcode = 'check_violation';
    end if;
    if new.offered_price_minor > cap_minor then
      raise exception 'OFFER_ABOVE_CAP: maximum is % minor units', cap_minor
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create trigger pickup_requests_before_insert before insert on public.pickup_requests
  for each row execute function private.pickup_requests_before_insert();

-- ---------------------------------------------------------------------------
-- Atomic accept: the single conditional UPDATE is what guarantees that two
-- riders pressing Accept at the same moment cannot both get the job.
-- ---------------------------------------------------------------------------
create function public.accept_pickup_job(p_request_id uuid)
returns public.pickup_requests
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  my_offer public.job_offers%rowtype;
  result public.pickup_requests%rowtype;
begin
  if me is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;

  select * into my_offer from public.job_offers o
  where o.request_id = p_request_id and o.rider_id = me and o.response = 'PENDING'
    and o.expires_at > now()
  order by o.wave desc limit 1;
  if not found then
    raise exception 'NO_ACTIVE_OFFER' using errcode = 'insufficient_privilege';
  end if;

  update public.pickup_requests r
  set status = 'ASSIGNED',
      rider_id = me,
      assigned_at = now(),
      agreed_price_minor = coalesce(r.offered_price_minor, r.official_price_minor)
  where r.id = p_request_id and r.status = 'SEARCHING' and r.expires_at > now()
  returning * into result;

  if not found then
    update public.job_offers set response = 'WITHDRAWN', responded_at = now()
    where id = my_offer.id;
    raise exception 'JOB_ALREADY_TAKEN' using errcode = 'serialization_failure';
  end if;

  update public.job_offers set response = 'ACCEPTED', responded_at = now()
  where id = my_offer.id;
  update public.job_offers set response = 'WITHDRAWN', responded_at = now()
  where request_id = p_request_id and id <> my_offer.id and response = 'PENDING';

  return result;
end $$;

revoke all on function public.accept_pickup_job(uuid) from public, anon;
grant execute on function public.accept_pickup_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.dispatch_settings enable row level security;
alter table public.pickup_requests   enable row level security;
alter table public.job_offers        enable row level security;

grant select on public.dispatch_settings to authenticated;
create policy dispatch_settings_read on public.dispatch_settings for select to authenticated using (true);

-- Requester sees own requests; rider sees requests offered to or assigned to them.
grant select on public.pickup_requests to authenticated;
create policy pickup_requests_read on public.pickup_requests for select to authenticated using (
  requester_id = (select auth.uid())
  or rider_id = (select auth.uid())
  or id in (
    select o.request_id from public.job_offers o
    where o.rider_id = (select auth.uid()) and o.response = 'PENDING'
  )
  or (select private.is_admin())
);

-- Riders see only their own offers; requesters never see who else was offered.
grant select on public.job_offers to authenticated;
create policy job_offers_read on public.job_offers for select to authenticated using (
  rider_id = (select auth.uid()) or (select private.is_admin())
);
