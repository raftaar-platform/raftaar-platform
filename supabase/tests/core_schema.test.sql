-- Core schema tests (T-018 … T-021).
--
-- Runs inside a single transaction and ALWAYS rolls back: the last statement raises
-- 'ALL_TESTS_PASSED'. Any other error message means a test failed. Safe to run against
-- any environment because nothing is committed.
--
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/core_schema.test.sql
--   -> expected output: ERROR:  ALL_TESTS_PASSED

do $$
declare
  u_seller_a uuid := gen_random_uuid();
  u_seller_b uuid := gen_random_uuid();
  u_hub      uuid := gen_random_uuid();
  s_a uuid; s_b uuid;
  isb uuid; mux uuid; isb_city uuid;
  p1 uuid; p2 uuid;
  v_awb text; v_cur text; n int; failed boolean;
begin
  -- ---------- reference data ----------
  select count(*) into n from public.countries;            assert n = 5, 'expected 5 countries';
  select count(*) into n from public.cities where is_pilot; assert n = 10, 'expected 10 pilot cities';
  select count(*) into n from public.nodes where type = 'city_hub'; assert n = 7, 'expected 7 hubs';
  select count(*) into n from public.nodes where type = 'outlet' and parent_node_id is not null;
  assert n = 3, 'expected 3 RYK outlets under a hub';

  -- ---------- AWB parity with packages/domain ----------
  assert private.format_awb('PK', 1) = 'REPK0000000018', 'AWB must match TS formatAwb(PK,1)';
  assert private.luhn_check_digit('7992739871') = 3, 'standard Luhn vector';

  -- ---------- fixtures (fake people) ----------
  insert into auth.users (id, email) values
    (u_seller_a, 'seller-a@example.test'), (u_seller_b, 'seller-b@example.test'),
    (u_hub, 'hub@example.test');
  insert into public.profiles (id, full_name) values
    (u_seller_a, 'Seller A'), (u_seller_b, 'Seller B'), (u_hub, 'Hub Staff');
  insert into public.sellers (business_name) values ('Shop A') returning id into s_a;
  insert into public.sellers (business_name) values ('Shop B') returning id into s_b;
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into mux from public.nodes where code = 'MUX-HUB-01';
  select city_id into isb_city from public.nodes where id = isb;
  insert into public.role_assignments (profile_id, role, seller_id) values
    (u_seller_a, 'seller_owner', s_a), (u_seller_b, 'seller_owner', s_b);
  insert into public.role_assignments (profile_id, role, node_id) values (u_hub, 'hub_staff', isb);

  -- role scope constraint
  failed := false;
  begin
    insert into public.role_assignments (profile_id, role) values (u_hub, 'hub_staff');
  exception when check_violation then failed := true; end;
  assert failed, 'hub_staff without a node must be rejected';

  -- ---------- booking ----------
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
      destination_node_id, receiver_name, receiver_phone, receiver_email, receiver_address,
      receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_a, 'seller_portal', 'inter_city', isb, mux, 'Ahmed', '+923001234567',
      'buyer@example.test', 'House 1, Street 2', isb_city, 500, 250000, 23000)
  returning id, awb, currency into p1, v_awb, v_cur;
  assert v_awb ~ '^REPK[0-9]{10}$', 'AWB assigned on insert';
  assert v_cur = 'PKR', 'currency filled from country';
  select count(*) into n from public.parcel_events where parcel_id = p1 and event_type = 'booked';
  assert n = 1, 'booking writes an event';

  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name,
      receiver_phone, receiver_address, receiver_city_id, weight_grams, delivery_fee_minor)
  values ('PK', s_b, 'seller_portal', 'intra_city', 'Bilal', '+923007654321',
      'Shop 5, Main Bazaar', isb_city, 900, 15000)
  returning id into p2;

  -- bad phone rejected
  failed := false;
  begin
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name,
        receiver_phone, receiver_address, receiver_city_id, weight_grams, delivery_fee_minor)
    values ('PK', s_a, 'api', 'intra_city', 'X Y', '03001234567', 'Somewhere 1', isb_city, 1, 1);
  exception when check_violation then failed := true; end;
  assert failed, 'non-E.164 phone must be rejected';

  -- ---------- state machine ----------
  failed := false;
  begin
    update public.parcels set state = 'DELIVERED' where id = p1;
  exception when check_violation then failed := true; end;
  assert failed, 'BOOKED -> DELIVERED must be rejected';

  update public.parcels set state = 'CONFIRMED' where id = p1;
  update public.parcels set state = 'PICKED' where id = p1;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p1;
  update public.parcels set state = 'ATTEMPT_FAILED' where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p1;
  update public.parcels set state = 'ATTEMPT_FAILED' where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p1;
  select attempts into n from public.parcels where id = p1;
  assert n = 3, 'attempts counted on each OUT_FOR_DELIVERY';

  update public.parcels set state = 'ATTEMPT_FAILED' where id = p1;
  failed := false;
  begin
    update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p1;
  exception when check_violation then failed := true; end;
  assert failed, '4th delivery attempt must be rejected';

  -- proof of delivery required
  update public.parcels set state = 'CONFIRMED' where id = p2;
  update public.parcels set state = 'PICKED' where id = p2;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p2;
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p2;
  failed := false;
  begin
    update public.parcels set state = 'DELIVERED' where id = p2;
  exception when check_violation then failed := true; end;
  assert failed, 'DELIVERED without proof must be rejected';

  update public.parcels set state = 'DELIVERED', pod_method = 'HUB_CALL',
      pod_call_log_id = 'call-1', pod_receiver_name = 'Bilal', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.684400, pod_lng = 73.047900, pod_accuracy_m = 12, delivered_at = now()
  where id = p2;

  failed := false;
  begin
    update public.parcels set state = 'RTO_INITIATED' where id = p2;
  exception when check_violation then failed := true; end;
  assert failed, 'DELIVERED is terminal';

  select count(*) into n from public.parcel_events where parcel_id = p1;
  assert n = 10, format('every state change logged (got %s)', n);

  -- append-only log
  failed := false;
  begin
    update public.parcel_events set reason_code = 'x' where parcel_id = p1;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'parcel_events must be append-only';

  -- ---------- RLS ----------
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_seller_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.parcels;        assert n = 1, 'seller A sees only own parcel';
  select count(*) into n from public.parcels where id = p2; assert n = 0, 'seller A cannot see seller B';
  select count(*) into n from public.sellers;        assert n = 1, 'seller A sees only own seller';
  select count(*) into n from public.profiles;       assert n = 1, 'seller sees only own profile';

  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.parcels where id in (p1, p2); assert n = 2, 'ISB hub staff sees both parcels at ISB';
  select count(*) into n from public.sellers;        assert n = 0, 'hub staff cannot list sellers';

  failed := false;
  begin
    update public.parcels set state = 'CANCELLED' where id = p1;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'clients cannot update parcels directly';

  execute 'reset role';

  execute 'set local role anon';
  failed := false;
  begin
    select count(*) into n from public.parcels;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'anonymous users cannot read parcels';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
