-- T-140 (FL-20): morning payout queue, slip photo required, seller view, paid email.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid(); u_hub uuid := gen_random_uuid();
  u_fin1 uuid := gen_random_uuid(); u_fin2 uuid := gen_random_uuid();
  s_id uuid; s2 uuid; isb uuid; isb_city uuid; p1 uuid; pay uuid; n int; failed boolean; v jsonb;
begin
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'pq' || i || '@example.test' from unnest(array[u_seller, u_rider, u_hub, u_fin1, u_fin2]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email)
  select u, 'Payout Person ' || i, 'pq' || i || '@example.test'
  from unnest(array[u_seller, u_rider, u_hub, u_fin1, u_fin2]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.sellers (business_name, status) values ('Shop Q', 'active') returning id into s_id;
  insert into public.sellers (business_name, status) values ('Shop Empty', 'active') returning id into s2;
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_seller, 'seller_owner', s_id);
  insert into public.role_assignments (profile_id, role, node_id) values (u_hub, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role) values (u_fin1, 'finance'), (u_fin2, 'finance');

  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234599', 'buyer-q@example.test',
      'House 1', isb_city, 500, 250000, 23000)
  returning id into p1;
  update public.parcels set state = 'CONFIRMED' where id = p1;
  update public.parcels set state = 'PICKED' where id = p1;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id = p1;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p1;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_cash_deposit(u_rider, isb, 250000);
  execute 'reset role';

  -- A. the queue makes one draft for the seller with money due, none for the empty seller, and none twice
  n := private.run_payout_queue();
  assert n >= 1, 'A: queue made a draft';
  select id into pay from public.payouts where seller_id = s_id and status = 'DRAFT';
  assert pay is not null, 'A: draft for Shop Q';
  assert not exists (select 1 from public.payouts where seller_id = s2), 'A: nothing for empty seller';
  perform private.run_payout_queue();
  assert (select count(*) from public.payouts where seller_id = s_id) = 1, 'A: no second draft';
  assert exists (select 1 from cron.job where jobname = 'payout-queue' and schedule = '0 1 * * *'), 'A: 06:00 PKT job';

  -- B. finance queue; seller cannot see it
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.finance_payout_queue(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: seller cannot see finance queue';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.finance_payout_queue();
  assert exists (select 1 from jsonb_array_elements(v) e where (e ->> 'id')::uuid = pay and e ->> 'status' = 'DRAFT'), 'B: draft listed';
  perform public.approve_payout(pay);

  -- C. paid needs an uploaded slip; then the seller sees it and gets an email
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.mark_payout_paid(pay, 'TXN-555', pay::text || '/photo-1.jpg', '4417');
  exception when check_violation then failed := sqlerrm = 'SLIP_PHOTO_MISSING'; end;
  assert failed, 'C: slip photo required';
  insert into storage.objects (bucket_id, name) values ('payout-slips', pay::text || '/photo-1.jpg');
  perform public.mark_payout_paid(pay, 'TXN-555', pay::text || '/photo-1.jpg', '4417');
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.my_payouts();
  assert v -> 0 ->> 'status' = 'PAID' and v -> 0 ->> 'txn' = 'TXN-555' and v -> 0 ->> 'from_last4' = '4417', 'C: seller sees payment';
  assert exists (select 1 from storage.objects where bucket_id = 'payout-slips' and name = pay::text || '/photo-1.jpg'), 'C: seller can read own slip';
  execute 'reset role';
  assert exists (select 1 from public.notifications where template = 'payout_paid' and recipient_id = u_seller), 'C: email queued';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
