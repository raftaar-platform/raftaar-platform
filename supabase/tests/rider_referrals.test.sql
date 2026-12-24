-- T-074 (riders) (ADR 0038): rider referrals. Self-referral and rings blocked (phone and CNIC are unique per
-- account, so a second account with the same ones cannot exist); new rider gets Rs 500
-- at 50 deliveries; referrer gets Rs 1,500 at 100 deliveries after a 14-day hold, unless the new
-- rider still holds cash (then finance decides). Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  u_d uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_fi uuid := gen_random_uuid(); u_f2 uuid := gen_random_uuid();
  u_s uuid := gen_random_uuid();
  sid uuid; isb uuid; city uuid; code_a text; code_b text; i int; p uuid;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_a, 'rr-a@example.test'), (u_b, 'rr-b@example.test'),
    (u_c, 'rr-c@example.test'), (u_d, 'rr-d@example.test'), (u_e, 'rr-e@example.test'),
    (u_fi, 'rr-fi@example.test'), (u_f2, 'rr-f2@example.test'), (u_s, 'rr-s@example.test');
  insert into public.profiles (id, full_name, phone) values (u_a, 'Ahmed', '+923005550001'), (u_b, 'Bilal', '+923005550002'),
    (u_c, 'Sana', '+923005550003'), (u_d, 'Danish', '+923005550004'), (u_e, 'Erum', '+923005550005'),
    (u_fi, 'Fin', null), (u_f2, 'Fin Two', null), (u_s, 'Shop', null)
  on conflict (id) do update set phone = excluded.phone;
  insert into public.role_assignments (profile_id, role) values (u_fi, 'finance'), (u_f2, 'finance');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Shop One', 'active', 'approved', city, '+923009990000', 'Shop 1, Blue Area') returning id into sid;
  insert into public.riders (profile_id, home_node_id, kind)
  values (u_a, isb, 'employee'), (u_b, isb, 'employee'), (u_c, isb, 'employee'), (u_d, isb, 'employee'), (u_e, isb, 'employee');
  update public.riders set created_at = now() - interval '40 days' where profile_id = u_e;
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_fi, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id in (u_a, u_b, u_c, u_d, u_e);
  update public.riders set active = true where profile_id in (u_a, u_b, u_c, u_d, u_e);

  execute 'set local role authenticated';
  -- A. codes; self, ring, too late
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  code_a := public.my_rider_referral_code();
  assert code_a ~ '^RD-[A-HJ-NP-Z2-9]{6}$' and public.my_rider_referral_code() = code_a, 'A: stable code';
  assert public.apply_rider_referral_code(code_a) = 'self', 'A: self';
  perform set_config('request.jwt.claims', json_build_object('sub', u_e, 'role', 'authenticated')::text, true);
  assert public.apply_rider_referral_code(code_a) = 'too_late', 'A: joined 40 days ago';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  assert public.apply_rider_referral_code('RX-ABCDEF') = 'code', 'A: seller code is not a rider code';
  assert public.apply_rider_referral_code(lower(replace(code_a, '-', ''))) = 'ok', 'A: B uses A''s code';
  assert public.apply_rider_referral_code(code_a) = 'already', 'A: once';
  code_b := public.my_rider_referral_code();
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  assert public.apply_rider_referral_code(code_b) = 'ring', 'A: ring';
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  assert public.apply_rider_referral_code(code_a) = 'ok', 'A: D uses A''s code';

  -- B. B delivers 100 parcels one at a time: Rs 500 at the 50th, reward held at the 100th
  execute 'reset role';
  for i in 1..100 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', city, 400, 0, 15000)
    returning id into p;
    update public.parcels set state = 'CONFIRMED' where id = p;
    update public.parcels set state = 'PICKED' where id = p;
    update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
    update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_b where id = p;
    update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
        pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
    if i = 49 then
      assert not exists (select 1 from public.rider_referral_credits where referred_rider_id = u_b), 'B: nothing at 49';
    end if;
  end loop;
  assert (select amount_minor from public.rider_referral_credits where referred_rider_id = u_b and kind = 'NEWCOMER') = 50000, 'B: Rs 500 once';
  assert (select status = 'HELD' and release_after > now() from public.rider_referrals where referred_rider_id = u_b), 'B: held';

  -- C. paid once after the hold, into the referrer's rider earnings
  assert private.release_due_rider_referrals() = 0, 'C: still held';
  update public.rider_referrals set release_after = now() - interval '1 minute' where referred_rider_id = u_b;
  assert private.release_due_rider_referrals() = 1, 'C: released';
  assert private.release_due_rider_referrals() = 0, 'C: once';
  assert private.account_balance(private.ledger_account('RIDER_EARNINGS', 'PKR', p_rider => u_a)) = -150000, 'C: Rs 1,500 to A';

  -- D. the new rider still holds cash: flagged, not paid; only finance decides
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', city, 400, 250000, 15000)
  returning id into p;
  update public.parcels set state = 'CONFIRMED' where id = p;
  update public.parcels set state = 'PICKED' where id = p;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_d where id = p;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  assert private.rider_cash_minor(u_d) > 0, 'D: D holds cash';
  update public.rider_referrals set status = 'HELD', qualified_at = now() - interval '15 days',
    release_after = now() - interval '1 day' where referred_rider_id = u_d;
  assert private.release_due_rider_referrals() = 0, 'D: not paid';
  assert (select flags from public.rider_referrals where referred_rider_id = u_d) = array['cash_not_handed_in'], 'D: flagged';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.rider_referrals) = 2, 'D: A sees its two referrals';
  begin perform public.decide_rider_referral(u_d, true, 'looks fine'); assert false, 'D: finance only';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.rider_referrals) = 0, 'D: C sees none';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.decide_rider_referral(u_d, true, 'ok') = 'note', 'D: note needed';
  -- Two people: the first approval waits; the same person cannot be the second; another finance person pays.
  assert public.decide_rider_referral(u_d, true, 'Cash handed in next morning, slip checked') = 'first_approval', 'D: first approval';
  assert not exists (select 1 from public.rider_referral_credits where referred_rider_id = u_d and kind = 'REFERRER'), 'D: not paid yet';
  assert public.decide_rider_referral(u_d, true, 'Approving again myself') = 'same_person', 'D: not the same person';
  perform set_config('request.jwt.claims', json_build_object('sub', u_f2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.decide_rider_referral(u_d, true, 'Checked the deposit slip too') = 'ok', 'D: second person pays';
  assert (select count(*) from public.rider_referral_credits where referred_rider_id = u_d and kind = 'REFERRER') = 1, 'D: paid once';

  raise exception 'ALL_TESTS_PASSED';
end $$;
