-- FL-33 pickup jobs tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_req uuid := gen_random_uuid();
  u_r1  uuid := gen_random_uuid();
  u_r2  uuid := gen_random_uuid();
  u_r3  uuid := gen_random_uuid();
  isb uuid; isb_city uuid; req uuid; req2 uuid;
  r public.pickup_requests%rowtype;
  n int; failed boolean; msg text;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values
    (u_req, 'requester@example.test'), (u_r1, 'r1@example.test'),
    (u_r2, 'r2@example.test'), (u_r3, 'r3@example.test');
  insert into public.profiles (id, full_name) values
    (u_req, 'Requester'), (u_r1, 'Rider One'), (u_r2, 'Rider Two'), (u_r3, 'Rider Three');
  insert into public.riders (profile_id, home_node_id, kind) values
    (u_r1, isb, 'gig'), (u_r2, isb, 'gig'), (u_r3, isb, 'gig');
  -- T-073: riders need verified documents before they can be active
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_req, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = any(array[u_r1, u_r2, u_r3]);
  update public.riders set active = true where profile_id = any(array[u_r1, u_r2, u_r3]);

  -- offer below the 70% floor is rejected (official 200.00 -> floor 140.00)
  failed := false;
  begin
    insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
        pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode,
        official_price_minor, offered_price_minor)
    values ('PK', u_req, 'House 1, F-6', 33.7294, 73.0758, 'Shop 2, G-9', isb_city, 1000,
        'CUSTOMER_OFFER', 20000, 13999);
  exception when check_violation then
    get stacked diagnostics msg = message_text;
    failed := msg like 'OFFER_BELOW_FLOOR%';
  end;
  assert failed, 'offer below 70% must be rejected with OFFER_BELOW_FLOOR';

  -- above the 200% cap is rejected
  failed := false;
  begin
    insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
        pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode,
        official_price_minor, offered_price_minor)
    values ('PK', u_req, 'House 1, F-6', 33.7294, 73.0758, 'Shop 2, G-9', isb_city, 1000,
        'CUSTOMER_OFFER', 20000, 40001);
  exception when check_violation then failed := true; end;
  assert failed, 'offer above 200% must be rejected';

  -- valid customer offer at exactly the floor
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode,
      official_price_minor, offered_price_minor)
  values ('PK', u_req, 'House 1, F-6', 33.7294, 73.0758, 'Shop 2, G-9', isb_city, 1000,
      'CUSTOMER_OFFER', 20000, 14000)
  returning id into req;
  select * into r from public.pickup_requests where id = req;
  assert r.status = 'SEARCHING' and r.currency = 'PKR' and r.commission_bps = 1500,
    'defaults filled from settings';
  assert r.expires_at > now(), 'expiry set';

  -- broadcast offer to riders 1 and 2 (rider 3 not offered)
  insert into public.job_offers (request_id, rider_id, wave, exclusive, radius_m, distance_m, rider_earning_minor, expires_at)
  values (req, u_r1, 1, false, 3000, 500, 11900, now() + interval '2 minutes'),
         (req, u_r2, 1, false, 3000, 1200, 11900, now() + interval '2 minutes');

  execute 'set local role authenticated';

  -- rider 3 has no offer: cannot see or accept
  perform set_config('request.jwt.claims', json_build_object('sub', u_r3, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pickup_requests; assert n = 0, 'unoffered rider sees nothing';
  failed := false;
  begin
    perform public.accept_pickup_job(req);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'rider without an offer cannot accept';

  -- rider 2 sees the job and only their own offer
  perform set_config('request.jwt.claims', json_build_object('sub', u_r2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pickup_requests; assert n = 1, 'offered rider sees the job';
  select count(*) into n from public.job_offers;      assert n = 1, 'rider sees only own offer';

  -- rider 1 accepts first
  perform set_config('request.jwt.claims', json_build_object('sub', u_r1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into r from public.accept_pickup_job(req);
  assert r.status = 'ASSIGNED' and r.rider_id = u_r1, 'first accept wins';
  assert r.agreed_price_minor = 14000, 'agreed price = customer offer';

  -- rider 2 tries a moment later: refused, and the job vanished from their screen
  perform set_config('request.jwt.claims', json_build_object('sub', u_r2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.accept_pickup_job(req);
  exception when insufficient_privilege or serialization_failure then failed := true; end;
  assert failed, 'second accept must fail';
  select count(*) into n from public.pickup_requests; assert n = 0, 'taken job disappears for other riders';

  -- requester sees their request with the assigned rider
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pickup_requests where id = req and rider_id = u_r1;
  assert n = 1, 'requester sees assignment';
  select count(*) into n from public.job_offers; assert n = 0, 'requester never sees offers';

  -- clients cannot write requests directly
  failed := false;
  begin
    update public.pickup_requests set status = 'CANCELLED' where id = req;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'no direct updates by clients';

  execute 'reset role';

  -- official-rate request: agreed price = official; offer must be empty
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode, official_price_minor)
  values ('PK', u_req, 'House 9, F-7', 33.7200, 73.0600, 'Shop 3, I-8', isb_city, 500,
      'OFFICIAL', 25000)
  returning id into req2;
  insert into public.job_offers (request_id, rider_id, wave, exclusive, radius_m, distance_m, rider_earning_minor, expires_at)
  values (req2, u_r3, 1, true, 3000, 300, 21250, now() + interval '30 seconds');

  -- expired offer cannot be accepted
  insert into public.job_offers (request_id, rider_id, wave, exclusive, radius_m, distance_m, rider_earning_minor, expires_at)
  values (req2, u_r2, 2, true, 3000, 900, 21250, now() - interval '1 second');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_r2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.accept_pickup_job(req2);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'expired offer cannot be accepted';

  perform set_config('request.jwt.claims', json_build_object('sub', u_r3, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into r from public.accept_pickup_job(req2);
  assert r.agreed_price_minor = 25000, 'agreed price = official rate';
  execute 'reset role';

  select count(*) into n from public.job_offers where request_id = req and response = 'WITHDRAWN';
  assert n = 1, 'losing offer withdrawn';

  raise exception 'ALL_TESTS_PASSED';
end $$;
