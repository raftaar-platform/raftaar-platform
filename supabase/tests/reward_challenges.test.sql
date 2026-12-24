-- T-075 slice 2: challenges add their bonus once to whoever reaches the target in the range;
-- only admins create or cancel; my_reward_activity shows counts and progress to the owner only.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_r uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_ad uuid := gen_random_uuid();
  u_o uuid := gen_random_uuid();
  sid uuid; sid2 uuid; isb uuid; city uuid; p uuid; c_s uuid; c_r uuid; j jsonb; ok boolean; i int;
  today date := (now() at time zone 'Asia/Karachi')::date;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_r, 'rc-r@example.test'), (u_s, 'rc-s@example.test'),
    (u_ad, 'rc-a@example.test'), (u_o, 'rc-o@example.test');
  insert into public.profiles (id, full_name) values (u_r, 'Rider One'), (u_s, 'Ahmed'), (u_ad, 'Admin'), (u_o, 'Other')
    on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (u_ad, 'admin');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Challenge Shop', 'active', 'approved', city, '+923004480001', 'Shop 1, Street 2, G-9') returning id into sid;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Other Shop', 'active', 'approved', city, '+923004480002', 'Shop 3, Street 4, G-9') returning id into sid2;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_s, 'seller_owner', sid), (u_o, 'seller_owner', sid2);
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_ad, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;

  -- two delivered parcels for the shop, by the rider
  for i in 1..2 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
    returning id into p;
    update public.parcels set state = 'CONFIRMED' where id = p;
    update public.parcels set state = 'PICKED' where id = p;
    update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
    update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p;
    update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
        pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  end loop;

  -- A. only admins (with 2FA) create challenges
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  ok := false;
  begin perform public.create_reward_challenge('SELLER', 'Two parcels', 'دو پارسل', 2, 200, today, today + 5);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'A: seller cannot create';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  c_s := public.create_reward_challenge('seller', 'Two parcels this week', 'اس ہفتے دو پارسل', 2, 200, today - 1, today + 5);
  c_r := public.create_reward_challenge('RIDER', 'Three deliveries', 'تین ڈیلیوریاں', 3, 50, today - 1, today + 5);
  ok := false;
  begin perform public.create_reward_challenge('SELLER', 'Bad', 'خراب', 0, 200, today, today + 1);
  exception when check_violation then ok := true; end;
  assert ok, 'A: target must be at least 1';
  ok := false;
  begin perform public.create_reward_challenge('SELLER', 'Too long', 'بہت لمبا', 5, 10, today, today + 100);
  exception when check_violation then ok := true; end;
  assert ok, 'A: at most 92 days';
  assert jsonb_array_length(public.admin_reward_challenges()) = 2, 'A: admin list';
  execute 'reset role';

  -- B. hourly award: seller reached 2 -> +200 once; rider has 2 of 3 -> nothing
  assert private.award_reward_challenges() = 1, 'B: one award';
  assert private.award_reward_challenges() = 0, 'B: only once';
  assert (select sum(points) from public.reward_points where seller_id = sid and reason = 'CHALLENGE') = 200, 'B: seller bonus';
  assert not exists (select 1 from public.reward_points where rider_id = u_r and reason = 'CHALLENGE'), 'B: rider not yet';
  assert not exists (select 1 from public.reward_points where seller_id = sid2), 'B: other shop nothing';

  -- C. seller sees counts and progress; not another shop's
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  j := public.my_reward_activity(sid);
  assert (j ->> 'delivered_total')::int = 2 and (j ->> 'delivered_7d')::int = 2 and (j ->> 'rto_7d')::int = 0, 'C: counts';
  assert jsonb_array_length(j -> 'challenges') = 1, 'C: only seller challenges';
  assert (j -> 'challenges' -> 0 ->> 'progress')::int = 2 and (j -> 'challenges' -> 0 ->> 'awarded')::boolean, 'C: progress and awarded';
  assert (select sum(v::int) from jsonb_each_text(j -> 'weeks') x(k, v)) = 2, 'C: week counts';
  assert (public.my_reward_points(sid) ->> 'balance')::int = 220, 'C: balance includes the bonus';
  ok := false;
  begin perform public.my_reward_activity(sid2); exception when insufficient_privilege then ok := true; end;
  assert ok, 'C: not another shop';

  -- D. rider sees own progress (2 of 3)
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated')::text, true);
  j := public.my_reward_activity();
  assert (j -> 'challenges' -> 0 ->> 'progress')::int = 2 and not (j -> 'challenges' -> 0 ->> 'awarded')::boolean, 'D: rider progress';

  -- E. cancelled challenge stops awarding and disappears from the list
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.cancel_reward_challenge(c_r), 'E: cancel';
  assert not public.cancel_reward_challenge(c_r), 'E: cancel once';
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated')::text, true);
  assert jsonb_array_length(public.my_reward_activity() -> 'challenges') = 0, 'E: rider list empty';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
