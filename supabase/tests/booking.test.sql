-- T-054 single booking tests (FL-04). Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); new_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_new uuid; s_other uuid;
  r jsonb; r2 jsonb; failed boolean; msg text; ctx jsonb; n int;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'bk' || i || '@example.test' from unnest(array[a1, a2, ok_u, new_u, other_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Booking Person ' || i from unnest(array[a1, a2, ok_u, new_u, other_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  -- An approved tier-C seller in Islamabad, a seller still in review, and another approved seller.
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Booked Shop', 'active', 'approved', 'C', isb) returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id)
  values ('Waiting Shop', 'pending', 'submitted', isb) returning id into s_new;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'A', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (new_u, 'seller_owner', s_new), (other_u, 'seller_owner', s_other);

  execute 'set local role authenticated';

  -- 0. before a rate card is active, booking is closed
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  ctx := public.my_booking_context();
  assert (ctx ->> 'can_book')::boolean and (ctx ->> 'cod_limit_minor')::bigint = 1000000,
    'context: approved tier C seller, Rs 10,000 limit: ' || ctx::text;

  -- rate card made by one admin and switched on by another (maker-checker)
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 901, 'Booking test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- 1. an approved seller books; service follows the route; price is the account rate
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (public.my_booking_context() ->> 'rates_active')::boolean, 'rates active';
  r := public.book_parcel('Ahmed', '+923001234567', 'House 1, Street 2, Saddar', rwp, 800, 500000, 0, 'test-key-0001');
  assert r ->> 'awb' ~ '^REPK[0-9]{10}$', 'AWB issued: ' || r::text;
  assert r ->> 'service' = 'inter_city', 'Islamabad to Rawalpindi is inter-city';
  assert (r -> 'quote' ->> 'tier') = 'account' and (r -> 'quote' ->> 'delivery_fee_minor')::bigint = 22000,
    'approved seller pays the account rate: ' || (r -> 'quote')::text;
  assert exists (select 1 from public.parcels p where p.id = (r ->> 'parcel_id')::uuid and p.state = 'BOOKED'
                 and p.cod_amount_minor = 500000 and p.price_quote is not null), 'parcel saved as BOOKED';
  assert exists (select 1 from public.parcel_events e where e.parcel_id = (r ->> 'parcel_id')::uuid and e.event_type = 'booked'),
    'booking event written';

  -- 2. the same booking key returns the same parcel (double tap / retry)
  r2 := public.book_parcel('Ahmed', '+923001234567', 'House 1, Street 2, Saddar', rwp, 800, 500000, 0, 'test-key-0001');
  assert r2 ->> 'awb' = r ->> 'awb' and (r2 ->> 'repeat')::boolean, 'retry returns the first booking';
  select count(*) into n from public.parcels where booking_key = 'test-key-0001';
  assert n = 1, 'no duplicate parcel';

  r2 := public.book_parcel('Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 0, 'test-key-0002');
  assert r2 ->> 'service' = 'intra_city' and r2 ->> 'awb' <> r ->> 'awb', 'same city is intra-city, new AWB';

  -- 3. COD above the tier limit is refused with the limit in the message
  failed := false;
  begin perform public.book_parcel('Bilal', '+923221234567', 'Shop 5, Main Bazaar', rwp, 500, 1000001, 0, 'test-key-0003');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'COD_OVER_LIMIT:1000000', 'tier C limit enforced: ' || coalesce(msg, '');
  perform public.book_parcel('Bilal', '+923221234567', 'Shop 5, Main Bazaar', rwp, 500, 1000000, 0, 'test-key-0004');

  -- 4. bad input is refused
  failed := false;
  begin perform public.book_parcel('Hina', '03001234567', 'House 9, Model Town', rwp, 500, 0, 0, 'test-key-0005');
  exception when check_violation then failed := true; end;
  assert failed, 'phone must be in +92 form';
  failed := false;
  begin perform public.book_parcel('Hina', '+923001234567', 'House 9, Model Town', rwp, 0, 0, 0, 'test-key-0006');
  exception when check_violation then failed := true; end;
  assert failed, 'weight must be positive';
  failed := false;
  begin perform public.book_parcel('Hina', '+923001234567', 'House 9, Model Town', rwp, 500, 0, 0, 'x');
  exception when check_violation then failed := true; end;
  assert failed, 'booking key required';

  -- 5. sellers in review, and other people's sellers, cannot book
  perform set_config('request.jwt.claims', json_build_object('sub', new_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.book_parcel('Ali', '+923001234567', 'House 1, Street 2', rwp, 500, 0, 0, 'test-key-0007');
  exception when insufficient_privilege then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'SELLER_NOT_APPROVED', 'unapproved seller cannot book';
  assert not (public.my_booking_context() ->> 'can_book')::boolean, 'context says booking closed';
  failed := false;
  begin perform public.book_parcel('Ali', '+923001234567', 'House 1, Street 2', rwp, 500, 0, 0, 'test-key-0008', null, s_other);
  exception when insufficient_privilege then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'NOT_YOUR_SELLER', 'cannot book for someone else''s shop';

  -- 6. the other seller cannot see the first seller's parcels; the owner can
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert not exists (select 1 from public.parcels where seller_id = s_ok), 'parcels are private to the seller';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  select count(*) into n from public.parcels where seller_id = s_ok;
  assert n = 3, 'owner sees own parcels';

  -- 7. audit and privileges
  execute 'reset role';
  assert (select count(*) from public.audit_log where action = 'parcel_booked' and new_value ->> 'seller' = s_ok::text) = 3,
    'each booking audited once';
  assert not has_function_privilege('anon', 'public.book_parcel(text, text, text, uuid, int, bigint, bigint, text, text, uuid)', 'execute'),
    'anon cannot book';

  raise exception 'ALL_TESTS_PASSED';
end $$;
