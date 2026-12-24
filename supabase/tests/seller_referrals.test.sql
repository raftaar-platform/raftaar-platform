-- T-074 (ADR 0038): seller referrals. Self-referral and rings blocked; newcomer gets Rs 20 on the
-- first 10 deliveries; referrer gets Rs 1,000 after the 50th delivery and a 14-day hold; flagged
-- rewards wait for finance. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  u_fi uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid();
  sa uuid; sb uuid; sc uuid; isb uuid; city uuid; code_a text; code_b text; i int; p uuid;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_a, 'ref-a@example.test'), (u_b, 'ref-b@example.test'),
    (u_c, 'ref-c@example.test'), (u_fi, 'ref-fi@example.test'), (u_rider, 'ref-r@example.test');
  insert into public.profiles (id, full_name) values (u_a, 'Ahmed'), (u_b, 'Bilal'), (u_c, 'Sana'), (u_fi, 'Fin'), (u_rider, 'Rider')
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Ahmed Store', 'active', 'approved', city, '+923001111111', 'House 1, Street 2, G-9') returning id into sa;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Bilal Store', 'active', 'approved', city, '+923002222222', 'Shop 4, Blue Area') returning id into sb;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Sana Store', 'active', 'approved', city, '+923001111111', 'Flat 9, F-7') returning id into sc;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_a, 'seller_owner', sa), (u_b, 'seller_owner', sb), (u_c, 'seller_owner', sc);
  insert into public.role_assignments (profile_id, role) values (u_fi, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_fi, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;

  execute 'set local role authenticated';
  -- A. codes; self, shared phone and ring are blocked
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  code_a := public.my_referral_code(sa);
  assert code_a ~ '^RX-[A-HJ-NP-Z2-9]{6}$' and public.my_referral_code(sa) = code_a, 'A: stable code';
  assert public.apply_referral_code(sa, code_a) = 'self', 'A: self';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  assert public.apply_referral_code(sc, code_a) = 'self', 'A: same phone';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  assert public.apply_referral_code(sb, 'RX-0000') = 'code', 'A: bad code';
  assert public.apply_referral_code(sb, lower(replace(code_a, '-', ''))) = 'ok', 'A: B uses A''s code';
  assert public.apply_referral_code(sb, code_a) = 'already', 'A: once';
  code_b := public.my_referral_code(sb);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  assert public.apply_referral_code(sa, code_b) = 'ring', 'A: ring';

  -- B. 50 deliveries for B, one at a time: Rs 20 on the first 10, then the reward is held
  execute 'reset role';
  for i in 1..50 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sb, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', city, 400, 0, 15000)
    returning id into p;
    update public.parcels set state = 'CONFIRMED' where id = p;
    update public.parcels set state = 'PICKED' where id = p;
    update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
    update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id = p;
    update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
        pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  end loop;
  assert (select count(*) from public.referral_credits where kind = 'NEWCOMER' and seller_id = sb) = 10, 'B: 10 newcomer credits';
  assert (select sum(amount_minor) from public.referral_credits where kind = 'NEWCOMER' and seller_id = sb) = 20000, 'B: Rs 200 total';
  assert (select status = 'HELD' and release_after > now() from public.seller_referrals where referred_seller_id = sb), 'B: held';

  -- C. hold not over: nothing released; after the hold: released once
  assert private.release_due_referrals() = 0, 'C: still held';
  update public.seller_referrals set release_after = now() - interval '1 minute' where referred_seller_id = sb;
  assert private.release_due_referrals() = 1, 'C: released';
  assert private.release_due_referrals() = 0, 'C: once';
  assert (select amount_minor from public.referral_credits where kind = 'REFERRER' and seller_id = sa) = 100000, 'C: Rs 1,000 to A';

  -- D. a flagged reward waits for finance; only finance decides
  update public.seller_referrals set status = 'HELD', flags = array['shared_payout_account'], release_after = now() - interval '1 day'
  where referred_seller_id = sb;
  assert private.release_due_referrals() = 0, 'D: flagged not auto-released';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  begin perform public.decide_referral(sb, true, 'looks fine'); assert false, 'D: finance only';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.seller_referrals) = 1, 'D: A sees only its own referral';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.decide_referral(sb, false, 'no') = 'note', 'D: note needed';
  assert public.decide_referral(sb, false, 'Same family account, checked by phone') = 'ok', 'D: blocked';
  assert (select status from public.seller_referrals where referred_seller_id = sb) = 'BLOCKED', 'D: status';

  raise exception 'ALL_TESTS_PASSED';
end $$;
