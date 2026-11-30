-- FL-33 dispatch engine tests. Replays the planOfferWaves() scenario from
-- packages/domain/test/dispatch.test.ts. Always rolls back; success = ALL_TESTS_PASSED.

do $$
declare
  u_req uuid := gen_random_uuid();
  near uuid := gen_random_uuid(); mid uuid := gen_random_uuid();
  far uuid := gen_random_uuid();  out_r uuid := gen_random_uuid();
  off_r uuid := gen_random_uuid(); stale uuid := gen_random_uuid(); bike uuid := gen_random_uuid();
  isb uuid; isb_city uuid; req uuid; req2 uuid; req3 uuid; req4 uuid;
  plat numeric := 33.7294; plng numeric := 73.0758;
  n int; ids uuid[]; failed boolean; o public.job_offers%rowtype; r public.pickup_requests%rowtype;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';

  insert into auth.users (id, email)
  select u, 'u' || i || '@example.test'
  from unnest(array[u_req, near, mid, far, out_r, off_r, stale, bike]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Person ' || i
  from unnest(array[u_req, near, mid, far, out_r, off_r, stale, bike]) with ordinality t(u, i);
  insert into public.riders (profile_id, home_node_id, kind, vehicle)
  select u, isb, 'gig', case when u = bike then 'bicycle' else 'motorcycle' end
  from unnest(array[near, mid, far, out_r, off_r, stale, bike]) u;
  -- T-073: riders need verified documents before they can be active
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_req, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = any(array[near, mid, far, out_r, off_r, stale, bike]);
  update public.riders set active = true where profile_id = any(array[near, mid, far, out_r, off_r, stale, bike]);

  -- positions: km north of the pickup (1 km = 1/111.2 degree latitude)
  insert into public.rider_presence (rider_id, online, lat, lng, recorded_at) values
    (near,  true,  plat + 0.5 / 111.2, plng, now()),
    (mid,   true,  plat + 1.2 / 111.2, plng, now()),
    (far,   true,  plat + 2.5 / 111.2, plng, now()),
    (out_r, true,  plat + 6.0 / 111.2, plng, now()),
    (off_r, false, plat + 0.1 / 111.2, plng, now()),                      -- offline
    (stale, true,  plat + 0.2 / 111.2, plng, now() - interval '10 minutes'), -- old location
    (bike,  true,  plat + 0.3 / 111.2, plng, now());                      -- bicycle, 10 kg max

  assert abs(private.distance_m(plat, plng, plat + 1 / 111.2, plng) - 1000) < 10, 'haversine ~1 km';
  assert private.percent_of_minor(100, 250) = 2 and private.percent_of_minor(300, 250) = 8,
    'banker''s rounding matches money.ts';

  -- OFFICIAL, 20 kg (bicycle excluded)
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode, official_price_minor)
  values ('PK', u_req, 'House 1, F-6', plat, plng, 'Shop 2, G-9', isb_city, 20000, 'OFFICIAL', 20000)
  returning id into req;

  select array_agg(rider_id order by distance_m) into ids from private.eligible_riders(req, 3000);
  assert ids = array[near, mid, far], 'eligible within 3 km = near, mid, far (offline, stale, bicycle excluded)';

  -- wave 1..3: one rider at a time, nearest first
  assert private.dispatch_next_wave(req) = 1, 'wave 1 creates one offer';
  select * into o from public.job_offers where request_id = req and wave = 1;
  assert o.rider_id = near and o.exclusive and o.radius_m = 3000, 'wave 1 -> nearest rider alone';
  assert o.rider_earning_minor = 17000, 'earning = 200.00 - 15% commission';
  assert private.dispatch_next_wave(req) = 0, 'live offer: wait';

  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  perform private.dispatch_next_wave(req);
  select rider_id into o.rider_id from public.job_offers where request_id = req and wave = 2;
  assert o.rider_id = mid, 'wave 2 -> mid';

  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  perform private.dispatch_next_wave(req);
  select rider_id into o.rider_id from public.job_offers where request_id = req and wave = 3;
  assert o.rider_id = far, 'wave 3 -> far';

  -- wave 4: broadcast to everyone in 3 km
  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  assert private.dispatch_next_wave(req) = 3, 'wave 4 broadcasts to 3 riders';
  select count(*) into n from public.job_offers where request_id = req and wave = 4 and not exclusive and radius_m = 3000;
  assert n = 3, 'broadcast at 3 km';
  select count(*) into n from public.job_offers where request_id = req and response = 'EXPIRED';
  assert n = 3, 'earlier offers marked expired';

  -- wave 5: 5 km step has no fresh rider -> broadcast to the same 3
  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  assert private.dispatch_next_wave(req) = 3, 'wave 5 broadcast at 5 km';

  -- wave 6: 8 km brings the 6 km rider, offered alone first
  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  assert private.dispatch_next_wave(req) = 1, 'wave 6 single offer';
  select * into o from public.job_offers where request_id = req and wave = 6;
  assert o.rider_id = out_r and o.exclusive and o.radius_m = 8000, 'wave 6 -> 6 km rider alone at 8 km';

  -- wave 7: broadcast to all 4; after that nothing more to try
  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  assert private.dispatch_next_wave(req) = 4, 'wave 7 broadcast to 4';
  update public.job_offers set expires_at = now() - interval '1 second' where request_id = req and response = 'PENDING';
  assert private.dispatch_next_wave(req) = 0, 'all radius steps used';

  -- CUSTOMER_OFFER, 2 kg: first wave is a broadcast (bicycle now eligible)
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode,
      official_price_minor, offered_price_minor)
  values ('PK', u_req, 'House 1, F-6', plat, plng, 'Shop 2, G-9', isb_city, 2000,
      'CUSTOMER_OFFER', 20000, 16000)
  returning id into req2;
  assert private.dispatch_next_wave(req2) = 4, 'customer offer: broadcast to near, mid, far and bicycle';
  select count(*) into n from public.job_offers where request_id = req2 and exclusive;
  assert n = 0, 'no exclusive rounds in customer-offer mode';

  -- counter-offer flow
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', mid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.counter_pickup_job(req2, 13999);
  exception when check_violation then failed := true; end;
  assert failed, 'counter below 70% rejected';

  select * into o from public.counter_pickup_job(req2, 18000);
  assert o.response = 'COUNTERED' and o.counter_price_minor = 18000, 'counter recorded';

  failed := false;
  begin
    perform public.counter_pickup_job(req2, 17500);
  exception when check_violation then failed := true; end;
  assert failed, 'only one counter per rider';

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.job_offers; assert n = 1, 'requester sees the counter only';
  select * into r from public.accept_counter_offer(o.id);
  assert r.status = 'ASSIGNED' and r.rider_id = mid and r.agreed_price_minor = 18000,
    'requester accepts counter -> assigned at counter price';
  execute 'reset role';

  select count(*) into n from public.job_offers where request_id = req2 and response = 'PENDING';
  assert n = 0, 'other offers withdrawn';
  assert private.dispatch_next_wave(req2) = 0, 'assigned request is not dispatched again';

  -- counter not allowed on official rate
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode, official_price_minor)
  values ('PK', u_req, 'House 7, F-8', plat, plng, 'Shop 9, G-11', isb_city, 1000, 'OFFICIAL', 20000)
  returning id into req3;
  perform private.dispatch_next_wave(req3);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', near, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.counter_pickup_job(req3, 20000);
  exception when check_violation then failed := true; end;
  assert failed, 'no counter on official rate';
  execute 'reset role';

  -- expired request is closed by the tick
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat,
      pickup_lng, drop_address, drop_city_id, weight_grams, pricing_mode, official_price_minor, expires_at)
  values ('PK', u_req, 'House 3, F-10', plat, plng, 'Shop 4, G-6', isb_city, 1000, 'OFFICIAL', 20000,
      now() - interval '1 second')
  returning id into req4;
  perform private.dispatch_tick();
  select status into r.status from public.pickup_requests where id = req4;
  assert r.status = 'EXPIRED', 'timed-out request expires';

  -- presence RPC: only active riders
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.rider_heartbeat(true, 33.7, 73.0, 10);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'non-rider cannot post presence';
  perform set_config('request.jwt.claims', json_build_object('sub', near, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.rider_heartbeat(true, 33.71, 73.01, 8);
  execute 'reset role';
  select count(*) into n from public.rider_presence where rider_id = near and lat = 33.71;
  assert n = 1, 'rider heartbeat stored';

  -- the scheduler job exists
  select count(*) into n from cron.job where jobname = 'pickup-dispatch-tick';
  assert n = 1, 'dispatch tick scheduled';

  raise exception 'ALL_TESTS_PASSED';
end $$;
