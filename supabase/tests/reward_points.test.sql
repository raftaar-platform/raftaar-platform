-- T-075: activity points — seller and rider earn on DELIVERED (once), RTO earns nothing, an
-- admin can take points back, the ledger is append-only, and each user sees only their own.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_r uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_fi uuid := gen_random_uuid();
  u_ad uuid := gen_random_uuid(); u_o uuid := gen_random_uuid();
  sid uuid; sid2 uuid; isb uuid; city uuid; p uuid; q uuid; v_awb text; j jsonb; ok boolean;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_r, 'rw-r@example.test'), (u_s, 'rw-s@example.test'),
    (u_fi, 'rw-f@example.test'), (u_ad, 'rw-a@example.test'), (u_o, 'rw-o@example.test');
  insert into public.profiles (id, full_name) values (u_r, 'Rider One'), (u_s, 'Ahmed'), (u_fi, 'Fin'),
    (u_ad, 'Admin'), (u_o, 'Other') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (u_fi, 'finance'), (u_ad, 'admin');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Points Shop', 'active', 'approved', city, '+923004470001', 'Shop 1, Street 2, G-9') returning id into sid;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Other Shop', 'active', 'approved', city, '+923004470002', 'Shop 3, Street 4, G-9') returning id into sid2;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_s, 'seller_owner', sid), (u_o, 'seller_owner', sid2);
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_fi, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;

  -- A. delivered -> 10 to the seller and 10 to the rider, once
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
  returning id, awb into p, v_awb;
  update public.parcels set state = 'CONFIRMED' where id = p;
  update public.parcels set state = 'PICKED' where id = p;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p;
  assert not exists (select 1 from public.reward_points where parcel_id = p), 'A: nothing before delivery';
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  assert (select sum(points) from public.reward_points where parcel_id = p and seller_id = sid) = 10, 'A: seller 10';
  assert (select sum(points) from public.reward_points where parcel_id = p and rider_id = u_r) = 10, 'A: rider 10';
  assert (select expires_at::date from public.reward_points where parcel_id = p and seller_id = sid)
    = (now() + interval '12 months')::date, 'A: expires in 12 months';

  -- B. sent back to the seller (RTO) -> no points
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
  returning id into q;
  update public.parcels set state = 'CONFIRMED' where id = q;
  update public.parcels set state = 'PICKED' where id = q;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = q;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = q;
  update public.parcels set state = 'ATTEMPT_FAILED' where id = q;
  update public.parcels set state = 'RTO_INITIATED' where id = q;
  assert not exists (select 1 from public.reward_points where parcel_id = q), 'B: RTO earns nothing';

  -- C. append-only
  ok := false;
  begin update public.reward_points set points = 99 where parcel_id = p;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'C: no updates';
  ok := false;
  begin delete from public.reward_points where parcel_id = p;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'C: no deletes';

  -- D. seller sees own points and level; not another shop's
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  j := public.my_reward_points(sid);
  assert (j ->> 'balance')::int = 10 and (j ->> 'lifetime')::int = 10 and j ->> 'level' = 'BRONZE', 'D: seller view';
  assert j -> 'recent' -> 0 ->> 'awb' = v_awb, 'D: recent shows the parcel';
  ok := false;
  begin perform public.my_reward_points(sid2); exception when insufficient_privilege then ok := true; end;
  assert ok, 'D: not another shop';
  ok := false;
  begin perform public.my_reward_points(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'D: seller is not a rider';
  assert (select count(*) from public.reward_points) = 1, 'D: RLS shows only own rows';
  ok := false;
  begin perform public.reverse_parcel_rewards(v_awb, 'Returned by buyer'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'D: seller cannot take back';

  -- E. rider sees own points
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated')::text, true);
  assert (public.my_reward_points() ->> 'balance')::int = 10, 'E: rider view';

  -- F. admin takes back once, with a note
  perform set_config('request.jwt.claims', json_build_object('sub', u_ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  ok := false;
  begin perform public.reverse_parcel_rewards(v_awb, ''); exception when others then ok := sqlerrm = 'NOTE_REQUIRED'; end;
  assert ok, 'F: note required';
  assert public.reverse_parcel_rewards(v_awb, 'Returned by buyer, checked') = 2, 'F: two rows taken back';
  assert public.reverse_parcel_rewards(v_awb, 'Returned by buyer, checked') = 0, 'F: only once';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  j := public.my_reward_points(sid);
  assert (j ->> 'balance')::int = 0 and (j ->> 'lifetime')::int = 0, 'F: seller back to 0';

  -- G. finance sees points outstanding
  perform set_config('request.jwt.claims', json_build_object('sub', u_fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := public.reward_points_outstanding();
  assert (j ->> 'sellers')::int = 0 and (j ->> 'riders')::int = 0, 'G: outstanding';
  execute 'reset role';

  -- H. levels
  assert private.reward_level(499) = 'BRONZE' and private.reward_level(500) = 'SILVER'
     and private.reward_level(2000) = 'GOLD' and private.reward_level(5000) = 'PLATINUM', 'H: levels';

  raise exception 'ALL_TESTS_PASSED';
end $$;
