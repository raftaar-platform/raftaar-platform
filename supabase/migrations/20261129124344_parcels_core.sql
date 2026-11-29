-- T-021: parcel core — 15-state machine, AWB numbering, append-only event log.
-- The transition table below MUST equal TRANSITIONS in packages/domain/src/parcel-state.ts;
-- packages/domain/test/sql-parity.test.ts fails CI if they drift apart.

create type public.parcel_state as enum (
  'BOOKED', 'CONFIRMED', 'PICKUP_FAILED', 'PICKED', 'IN_HUB', 'IN_TRANSIT', 'DEST_HUB',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'ATTEMPT_FAILED', 'RTO_INITIATED', 'RTO_DELIVERED',
  'ON_HOLD', 'LOST_DAMAGED', 'CANCELLED'
);

create table public.parcel_transitions (
  from_state public.parcel_state not null,
  to_state   public.parcel_state not null,
  primary key (from_state, to_state)
);

-- parity:transitions:start
insert into public.parcel_transitions (from_state, to_state) values
  ('BOOKED', 'CONFIRMED'), ('BOOKED', 'CANCELLED'),
  ('CONFIRMED', 'PICKED'), ('CONFIRMED', 'PICKUP_FAILED'), ('CONFIRMED', 'CANCELLED'),
  ('PICKUP_FAILED', 'CONFIRMED'), ('PICKUP_FAILED', 'CANCELLED'),
  ('PICKED', 'IN_HUB'), ('PICKED', 'LOST_DAMAGED'),
  ('IN_HUB', 'IN_TRANSIT'), ('IN_HUB', 'OUT_FOR_DELIVERY'), ('IN_HUB', 'ON_HOLD'),
  ('IN_HUB', 'RTO_INITIATED'), ('IN_HUB', 'LOST_DAMAGED'),
  ('IN_TRANSIT', 'DEST_HUB'), ('IN_TRANSIT', 'LOST_DAMAGED'),
  ('DEST_HUB', 'OUT_FOR_DELIVERY'), ('DEST_HUB', 'ON_HOLD'), ('DEST_HUB', 'RTO_INITIATED'),
  ('DEST_HUB', 'LOST_DAMAGED'),
  ('OUT_FOR_DELIVERY', 'DELIVERED'), ('OUT_FOR_DELIVERY', 'ATTEMPT_FAILED'),
  ('OUT_FOR_DELIVERY', 'LOST_DAMAGED'),
  ('ATTEMPT_FAILED', 'OUT_FOR_DELIVERY'), ('ATTEMPT_FAILED', 'ON_HOLD'),
  ('ATTEMPT_FAILED', 'RTO_INITIATED'),
  ('ON_HOLD', 'IN_HUB'), ('ON_HOLD', 'DEST_HUB'), ('ON_HOLD', 'OUT_FOR_DELIVERY'),
  ('ON_HOLD', 'RTO_INITIATED'), ('ON_HOLD', 'LOST_DAMAGED'),
  ('RTO_INITIATED', 'RTO_DELIVERED'), ('RTO_INITIATED', 'LOST_DAMAGED');
-- parity:transitions:end

-- ---------------------------------------------------------------------------
-- AWB numbering: RE + country + 9-digit serial + Luhn check digit
-- (same algorithm as packages/domain/src/awb.ts)
-- ---------------------------------------------------------------------------

create table private.awb_counters (
  country_code char(2) primary key references public.countries (code),
  last_serial  bigint not null default 0 check (last_serial between 0 and 999999999)
);
insert into private.awb_counters (country_code) select code from public.countries;

create function private.luhn_check_digit(digits text) returns int
language plpgsql immutable strict set search_path = '' as $$
declare
  total int := 0;
  d int;
  dbl boolean := true;
begin
  if digits !~ '^[0-9]+$' then
    raise exception 'luhn input must be digits';
  end if;
  for i in reverse length(digits)..1 loop
    d := substr(digits, i, 1)::int;
    if dbl then
      d := d * 2;
      if d > 9 then d := d - 9; end if;
    end if;
    total := total + d;
    dbl := not dbl;
  end loop;
  return (10 - (total % 10)) % 10;
end $$;

create function private.format_awb(country char(2), serial bigint) returns text
language sql immutable strict set search_path = '' as $$
  select 'RE' || country || lpad(serial::text, 9, '0')
         || private.luhn_check_digit(lpad(serial::text, 9, '0'))::text;
$$;

create function private.next_awb(country char(2)) returns text
language plpgsql volatile set search_path = '' as $$
declare
  s bigint;
begin
  update private.awb_counters set last_serial = last_serial + 1
  where country_code = country
  returning last_serial into s;
  if s is null then
    raise exception 'No AWB counter for country %', country;
  end if;
  return private.format_awb(country, s);
end $$;

-- ---------------------------------------------------------------------------
-- Parcels
-- ---------------------------------------------------------------------------

create type public.service_type as enum ('intra_city', 'inter_city', 'partner', 'on_demand');
create type public.booking_channel as enum ('seller_portal', 'api', 'counter', 'marketplace');
create type public.pod_method as enum ('EMAIL_OTP', 'HUB_CALL');

create table public.parcels (
  id                    uuid primary key default gen_random_uuid(),
  awb                   text not null unique check (awb ~ '^RE[A-Z]{2}[0-9]{10}$'),
  country_code          char(2) not null references public.countries (code),
  seller_id             uuid not null references public.sellers (id) on delete restrict,
  booked_via            public.booking_channel not null,
  service               public.service_type not null,
  state                 public.parcel_state not null default 'BOOKED',
  origin_node_id        uuid references public.nodes (id) on delete restrict,
  destination_node_id   uuid references public.nodes (id) on delete restrict,
  current_node_id       uuid references public.nodes (id) on delete restrict,
  assigned_rider_id     uuid references public.riders (profile_id) on delete restrict,

  receiver_name         text not null check (length(trim(receiver_name)) between 2 and 120),
  receiver_phone        text not null check (receiver_phone ~ '^\+[1-9][0-9]{7,14}$'),
  receiver_email        text check (receiver_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  receiver_address      text not null check (length(trim(receiver_address)) >= 5),
  receiver_city_id      uuid not null references public.cities (id),

  weight_grams          int not null check (weight_grams between 1 and 100000),
  currency              char(3) not null check (currency ~ '^[A-Z]{3}$'),
  declared_value_minor  bigint not null default 0 check (declared_value_minor >= 0),
  cod_amount_minor      bigint not null default 0 check (cod_amount_minor >= 0),
  delivery_fee_minor    bigint not null check (delivery_fee_minor >= 0),

  attempts              smallint not null default 0 check (attempts between 0 and 3),
  pod_method            public.pod_method,
  pod_photo_path        text,
  pod_lat               numeric(9, 6),
  pod_lng               numeric(9, 6),
  pod_accuracy_m        numeric(7, 1),
  pod_receiver_name     text,
  pod_call_log_id       text,
  delivered_at          timestamptz,

  created_by            uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  version               int not null default 1,

  constraint delivered_needs_proof check (
    state <> 'DELIVERED' or (
      pod_method is not null and pod_photo_path is not null
      and pod_lat is not null and pod_lng is not null
      and pod_accuracy_m is not null and pod_accuracy_m > 0 and pod_accuracy_m <= 100
      and delivered_at is not null
      and (pod_method = 'EMAIL_OTP'
           or (pod_call_log_id is not null and length(trim(coalesce(pod_receiver_name, ''))) > 0))
    )
  )
);
comment on column public.parcels.receiver_email is
  'Required for EMAIL_OTP proof of delivery (ADR 0002); HUB_CALL fallback when absent.';

create index parcels_seller_idx on public.parcels (seller_id, created_at desc);
create index parcels_state_idx on public.parcels (state);
create index parcels_current_node_idx on public.parcels (current_node_id);
create index parcels_origin_node_idx on public.parcels (origin_node_id);
create index parcels_destination_node_idx on public.parcels (destination_node_id);
create index parcels_rider_idx on public.parcels (assigned_rider_id) where assigned_rider_id is not null;

-- Assign AWB and currency on insert; new parcels always start at BOOKED
-- (counter bookings move to PICKED through the normal transition path).
create function private.parcels_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.state <> 'BOOKED' then
    raise exception 'New parcels must start in BOOKED' using errcode = 'check_violation';
  end if;
  if new.awb is null then
    new.awb := private.next_awb(new.country_code);
  end if;
  new.created_by := coalesce(new.created_by, (select auth.uid()));
  if new.currency is null then
    select c.currency into new.currency from public.countries c where c.code = new.country_code;
  end if;
  return new;
end $$;

create trigger parcels_before_insert before insert on public.parcels
  for each row execute function private.parcels_before_insert();

-- Database-level guard for the state machine (BR-04 no skipping, BR-05 max 3 attempts).
create function private.parcels_guard_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.awb <> old.awb or new.seller_id <> old.seller_id or new.country_code <> old.country_code then
    raise exception 'awb, seller and country cannot change' using errcode = 'check_violation';
  end if;

  if new.state is distinct from old.state then
    if not exists (
      select 1 from public.parcel_transitions t
      where t.from_state = old.state and t.to_state = new.state
    ) then
      raise exception 'Illegal parcel transition % -> %', old.state, new.state
        using errcode = 'check_violation';
    end if;
    if new.state = 'OUT_FOR_DELIVERY' then
      if old.attempts >= 3 then
        raise exception 'Maximum 3 delivery attempts reached' using errcode = 'check_violation';
      end if;
      new.attempts := old.attempts + 1;
    end if;
  end if;

  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

create trigger parcels_guard_state before update on public.parcels
  for each row execute function private.parcels_guard_state();

-- ---------------------------------------------------------------------------
-- Append-only event log (scans, state changes, offline rider events)
-- ---------------------------------------------------------------------------

create table public.parcel_events (
  id               bigint generated always as identity primary key,
  parcel_id        uuid not null references public.parcels (id) on delete restrict,
  event_type       text not null check (event_type ~ '^[a-z_]{3,40}$'),
  from_state       public.parcel_state,
  to_state         public.parcel_state,
  node_id          uuid references public.nodes (id),
  actor_id         uuid references public.profiles (id),
  reason_code      text,
  lat              numeric(9, 6),
  lng              numeric(9, 6),
  accuracy_m       numeric(7, 1),
  occurred_at      timestamptz not null,           -- device time
  recorded_at      timestamptz not null default now(),
  device_event_id  uuid unique,                    -- idempotency key from offline outbox
  payload          jsonb not null default '{}'::jsonb
);
create index parcel_events_parcel_idx on public.parcel_events (parcel_id, occurred_at);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id),
  action      text not null,
  entity_type text not null,
  entity_id   text,
  old_value   jsonb,
  new_value   jsonb,
  recorded_at timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);

create function private.forbid_update_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end $$;

create trigger parcel_events_append_only before update or delete on public.parcel_events
  for each row execute function private.forbid_update_delete();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function private.forbid_update_delete();

-- Every state change writes an event row automatically.
create function private.parcels_log_state_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.parcel_events
    (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
  values
    (new.id,
     case when tg_op = 'INSERT' then 'booked' else 'state_changed' end,
     case when tg_op = 'INSERT' then null else old.state end,
     new.state, new.current_node_id, (select auth.uid()), now());
  return null;
end $$;

create trigger parcels_log_insert after insert on public.parcels
  for each row execute function private.parcels_log_state_change();
create trigger parcels_log_state after update of state on public.parcels
  for each row when (old.state is distinct from new.state)
  execute function private.parcels_log_state_change();
