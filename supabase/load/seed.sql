-- T-151 load-test data. Runs ONLY on a throwaway local database (CI), never on production.
-- Size = a year at 10x the expected pilot peak (see docs/runbooks/load-test.md).
\set ON_ERROR_STOP on
\set parcels 300000
\set sellers 200
set statement_timeout = 0;

do $$
declare a1 uuid := '00000000-0000-4000-a000-000000000001'; a2 uuid := '00000000-0000-4000-a000-000000000002'; rs uuid;
begin
  insert into auth.users (id, email) values (a1, 'load-admin1@example.test'), (a2, 'load-admin2@example.test');
  insert into public.profiles (id, full_name, email) values (a1, 'Load Admin One', 'load-admin1@example.test'),
    (a2, 'Load Admin Two', 'load-admin2@example.test') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 951, 'Load test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);
end $$;

-- Sellers, each with one owner login.
create table public.load_sellers (k int primary key, user_id uuid not null, seller_id uuid not null);
insert into auth.users (id, email)
select ('00000000-0000-4000-b000-' || lpad(k::text, 12, '0'))::uuid, 'load-seller' || k || '@example.test'
from generate_series(1, :sellers) k;
insert into public.profiles (id, full_name, email)
select ('00000000-0000-4000-b000-' || lpad(k::text, 12, '0'))::uuid, 'Load Seller ' || k, 'load-seller' || k || '@example.test'
from generate_series(1, :sellers) k on conflict (id) do nothing;
with s as (
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  select 'Load Shop ' || k, 'active', 'approved', 'A', (select id from public.cities where name = 'Islamabad')
  from generate_series(1, :sellers) k returning id
), n as (select id, row_number() over (order by id) k from s)
insert into public.load_sellers select k, ('00000000-0000-4000-b000-' || lpad(k::text, 12, '0'))::uuid, id from n;
insert into public.role_assignments (profile_id, role, seller_id) select user_id, 'seller_owner', seller_id from public.load_sellers;

-- Hub staff at the Islamabad hub.
insert into auth.users (id, email) values ('00000000-0000-4000-c000-000000000001', 'load-hub@example.test');
insert into public.profiles (id, full_name, email) values ('00000000-0000-4000-c000-000000000001', 'Load Hub Staff', 'load-hub@example.test') on conflict (id) do nothing;
insert into public.role_assignments (profile_id, role, node_id)
values ('00000000-0000-4000-c000-000000000001', 'hub_staff', (select id from public.nodes where code = 'ISB-HUB-01'));

-- Bulk history: skip triggers (emails, outbox) while loading old rows.
set session_replication_role = replica;
create table public.load_awbs (n int primary key, awb text not null);
insert into public.load_awbs
select i, 'REZZ' || lpad(i::text, 9, '0') || private.luhn_check_digit(lpad(i::text, 9, '0'))
from generate_series(1, :parcels) i;

insert into public.parcels (awb, country_code, seller_id, booked_via, service, state, origin_node_id,
  destination_node_id, current_node_id, receiver_name, receiver_phone, receiver_address, receiver_city_id,
  weight_grams, currency, cod_amount_minor, delivery_fee_minor, pod_method, pod_photo_path, pod_lat, pod_lng,
  pod_accuracy_m, delivered_at, created_at, updated_at)
select a.awb, 'PK', s.seller_id, 'seller_portal', 'inter_city',
  st.state, isb.id, rwp.id, case when st.state = 'DELIVERED' then rwp.id else (array[isb.id, rwp.id])[1 + a.n % 2] end,
  'Ahmed ' || a.n, '+92300' || lpad((a.n % 10000000)::text, 7, '0'), 'House ' || a.n || ', Street 4, Rawalpindi', rwpc.id,
  500 + a.n % 4000, 'PKR', (a.n % 5) * 100000, 22000,
  case when st.state = 'DELIVERED' then 'EMAIL_OTP'::public.pod_method end,
  case when st.state = 'DELIVERED' then 'photo-' || a.n end,
  case when st.state = 'DELIVERED' then 33.6 end, case when st.state = 'DELIVERED' then 73.0 end,
  case when st.state = 'DELIVERED' then 12 end,
  case when st.state = 'DELIVERED' then t.at + interval '1 day' end, t.at, t.at
from public.load_awbs a
join public.load_sellers s on s.k = 1 + a.n % :sellers
cross join lateral (select now() - ((:parcels - a.n) * interval '60 seconds') as at) t
cross join lateral (select (case when a.n > :parcels - 3000 then (array['BOOKED','IN_HUB','IN_TRANSIT','DEST_HUB','OUT_FOR_DELIVERY'])[1 + a.n % 5]
                                 else (array['DELIVERED','DELIVERED','DELIVERED','DELIVERED','DELIVERED','DELIVERED','DELIVERED','DELIVERED','RTO_DELIVERED','CANCELLED'])[1 + a.n % 10] end)::public.parcel_state as state) st,
  (select id from public.nodes where code = 'ISB-HUB-01') isb,
  (select id from public.nodes where code = 'RWP-HUB-01') rwp,
  (select id from public.cities where name = 'Rawalpindi') rwpc;

insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, occurred_at, recorded_at)
select p.id, 'transition', null, s.st, p.current_node_id, p.created_at + s.k * interval '6 hours', p.created_at + s.k * interval '6 hours'
from public.parcels p
cross join lateral (values (0, 'BOOKED'::public.parcel_state), (1, 'IN_HUB'), (2, 'IN_TRANSIT'), (3, p.state)) s(k, st)
where p.awb like 'REZZ%';

insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key, status, sent_at, created_at, send_after)
select 'EMAIL', 'buyer' || n || '@example.test', 'parcel_booked', 'en', '{}', 'load:' || n, 'SENT', now(), now() - n * interval '30 seconds', now() - n * interval '30 seconds'
from generate_series(1, :parcels) n;
set session_replication_role = origin;

grant select on public.load_awbs, public.load_sellers to anon, authenticated;
analyze;
select (select count(*) from public.parcels) parcels, (select count(*) from public.parcel_events) events,
       (select count(*) from public.notifications) notifications;
