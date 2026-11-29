-- T-018 / T-019: countries, cities and the network node tree.
-- Multi-country from day one: ISO country + currency, E.164 phones, IANA time zones.

create table public.countries (
  code             char(2) primary key check (code ~ '^[A-Z]{2}$'),
  name             text not null,
  currency         char(3) not null check (currency ~ '^[A-Z]{3}$'),
  phone_prefix     text not null check (phone_prefix ~ '^\+[1-9][0-9]{0,3}$'),
  default_timezone text not null,
  default_locale   text not null,
  active           boolean not null default false
);
comment on table public.countries is 'Markets. Only active countries accept bookings.';

insert into public.countries (code, name, currency, phone_prefix, default_timezone, default_locale, active) values
  ('PK', 'Pakistan',             'PKR', '+92',  'Asia/Karachi', 'ur', true),
  ('SA', 'Saudi Arabia',         'SAR', '+966', 'Asia/Riyadh',  'ar', false),
  ('AE', 'United Arab Emirates', 'AED', '+971', 'Asia/Dubai',   'ar', false),
  ('BD', 'Bangladesh',           'BDT', '+880', 'Asia/Dhaka',   'bn', false),
  ('MY', 'Malaysia',             'MYR', '+60',  'Asia/Kuala_Lumpur', 'ms', false);

create table public.cities (
  id           uuid primary key default gen_random_uuid(),
  country_code char(2) not null references public.countries (code) on delete restrict,
  name         text not null,
  district     text,
  province     text,
  timezone     text not null,
  is_pilot     boolean not null default false,
  active       boolean not null default true,
  unique (country_code, name)
);
create index cities_country_idx on public.cities (country_code);

insert into public.cities (country_code, name, district, province, timezone, is_pilot) values
  ('PK', 'Islamabad',      'Islamabad',      'ICT',                'Asia/Karachi', true),
  ('PK', 'Rawalpindi',     'Rawalpindi',     'Punjab',             'Asia/Karachi', true),
  ('PK', 'Wah Cantt',      'Rawalpindi',     'Punjab',             'Asia/Karachi', true),
  ('PK', 'Taxila',         'Rawalpindi',     'Punjab',             'Asia/Karachi', true),
  ('PK', 'Peshawar',       'Peshawar',       'Khyber Pakhtunkhwa', 'Asia/Karachi', true),
  ('PK', 'Multan',         'Multan',         'Punjab',             'Asia/Karachi', true),
  ('PK', 'Rahim Yar Khan', 'Rahim Yar Khan', 'Punjab',             'Asia/Karachi', true),
  ('PK', 'Sadiqabad',      'Rahim Yar Khan', 'Punjab',             'Asia/Karachi', true),
  ('PK', 'Khanpur',        'Rahim Yar Khan', 'Punjab',             'Asia/Karachi', true),
  ('PK', 'Liaquatpur',     'Rahim Yar Khan', 'Punjab',             'Asia/Karachi', true);

create type public.node_type as enum (
  'outlet',            -- company-run booking & collection point
  'franchise_outlet',  -- partner-run booking & collection point
  'city_hub',          -- delivery station: sorting, riders, COD handover
  'gateway',           -- intercity hub at the bus terminal
  'warehouse'          -- Fulfilled by Raftaar (Release 2)
);

create table public.nodes (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2}$'),
  type           public.node_type not null,
  name           text not null,
  city_id        uuid not null references public.cities (id) on delete restrict,
  parent_node_id uuid references public.nodes (id) on delete restrict,
  address        text,
  lat            numeric(9, 6) check (lat between -90 and 90),
  lng            numeric(9, 6) check (lng between -180 and 180),
  phone          text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  timezone       text not null,
  active         boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint outlet_has_parent check (
    type not in ('outlet', 'franchise_outlet') or parent_node_id is not null
  )
);
comment on table public.nodes is
  'Physical network: outlets roll up to a city hub; hubs connect through gateways.';
comment on column public.nodes.active is 'False until the site is staffed and opened.';
create index nodes_city_idx on public.nodes (city_id);
create index nodes_parent_idx on public.nodes (parent_node_id);

-- One planned city hub per pilot city, plus tehsil outlets under Rahim Yar Khan.
-- Addresses and coordinates are filled in from the admin panel when sites are leased.
insert into public.nodes (code, type, name, city_id, timezone)
select v.code, 'city_hub', v.name, c.id, c.timezone
from (values
  ('ISB-HUB-01', 'Islamabad Hub',      'Islamabad'),
  ('RWP-HUB-01', 'Rawalpindi Hub',     'Rawalpindi'),
  ('WAH-HUB-01', 'Wah Cantt Hub',      'Wah Cantt'),
  ('TXL-HUB-01', 'Taxila Hub',         'Taxila'),
  ('PEW-HUB-01', 'Peshawar Hub',       'Peshawar'),
  ('MUX-HUB-01', 'Multan Hub',         'Multan'),
  ('RYK-HUB-01', 'Rahim Yar Khan Hub', 'Rahim Yar Khan')
) as v(code, name, city)
join public.cities c on c.name = v.city and c.country_code = 'PK';

insert into public.nodes (code, type, name, city_id, parent_node_id, timezone)
select v.code, 'outlet', v.name, c.id, hub.id, c.timezone
from (values
  ('SDQ-OUT-01', 'Sadiqabad Outlet',  'Sadiqabad'),
  ('KHP-OUT-01', 'Khanpur Outlet',    'Khanpur'),
  ('LQP-OUT-01', 'Liaquatpur Outlet', 'Liaquatpur')
) as v(code, name, city)
join public.cities c on c.name = v.city and c.country_code = 'PK'
cross join (select id from public.nodes where code = 'RYK-HUB-01') hub;
