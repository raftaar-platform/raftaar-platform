-- T-173: the public counter shows all Raftaar Express deliveries since 22 January 2020.
-- Founder, 21 Dec 2026: 1,026 deliveries made before this platform; new ones add on top.
create table public.site_counters (
  key        text primary key check (key ~ '^[a-z_]{3,40}$'),
  value      bigint not null check (value >= 0),
  since      date,
  note       text,
  updated_at timestamptz not null default now()
);
alter table public.site_counters enable row level security;
create policy site_counters_admin on public.site_counters for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select, insert, update on public.site_counters to authenticated;

insert into public.site_counters (key, value, since, note)
values ('deliveries_before_platform', 1026, date '2020-01-22',
        'Deliveries from 22 Jan 2020 until the platform went live (founder, 21 Dec 2026).');

create or replace function public.public_delivery_count()
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.site_counters where key = 'deliveries_before_platform'), 0)
       + (select count(*) from public.parcels where state = 'DELIVERED' and delivered_at is not null);
$$;
