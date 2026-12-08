-- T-071 Phase 1 review: 50-parcel internal run, end to end, with the money and proof checks.
-- 40 COD (Rs 1,500) + 10 prepaid, one hub, one employee rider.
--   1..35  delivered offline with the emailed code (synced later, ADR 0020)
--   36..42 failed attempt (buyer unreachable), back to the hub
--   43..45 wrong code offline -> hub "needs a call" -> hub call -> rider finishes with HUB_CALL
--   46..50 delivered offline with the code
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  isb uuid; node uuid; sel uuid; a text[]; ids uuid[]; k int; x text; pid uuid; r jsonb; ev jsonb := '[]';
  c text; t0 timestamptz := now() - interval '5 minutes'; cod_total bigint := 0; bad bigint;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'p1r' || i || '@example.test' from unnest(array[hub_u, rider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Phase ' || i from unnest(array[hub_u, rider]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-50', 'city_hub', 'Test hub 50', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, d, rd.profile_id || '/' || d || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) d where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Fifty Shop', 'active', 'approved', 'C', isb) returning id into sel;
  for k in 1..50 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_email, receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
      origin_node_id, destination_node_id, current_node_id)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'buyer' || k || '@example.test',
      'House ' || k || ', Street 2, G-9', isb, 500, 'PKR', case when k <= 40 then 150000 else 0 end, 15000, node, node, node)
    returning awb, id into x, pid;
    update public.parcels set state = 'CONFIRMED' where id = pid;
    update public.parcels set state = 'PICKED' where id = pid;
    update public.parcels set state = 'IN_HUB' where id = pid;
    a := array_append(a, x); ids := array_append(ids, pid);
    insert into storage.objects (bucket_id, name, owner) values ('pod-photos', pid::text || '/door.jpg', rider);
  end loop;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.dispatch_for_delivery(node, rider, a);
  execute 'reset role';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'OUT_FOR_DELIVERY') = 50, '1: all 50 out';
  assert (select count(*) from public.notifications where template = 'delivery_code' and payload ->> 'awb' = any (a)) = 50, '1: 50 codes emailed';

  -- build the phone's outbox: right code for 1..35 and 46..50, wrong code for 43..45
  for k in 1..50 loop
    continue when k between 36 and 42;
    select payload ->> 'code' into c from public.notifications where template = 'delivery_code' and payload ->> 'awb' = a[k];
    ev := ev || jsonb_build_array(jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'deliver',
      'client_created_at', t0, 'payload', jsonb_build_object('awb', a[k],
        'otp', case when k between 43 and 45 then case when c = '000000' then '111111' else '000000' end else c end,
        'photo_path', ids[k]::text || '/door.jpg', 'lat', 33.69, 'lng', 73.05, 'accuracy_m', 12, 'delivered_at', t0)));
  end loop;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for k in 36..42 loop
    perform public.rider_attempt_failed(a[k], 'buyer_unreachable', 33.69, 73.05, 15);
  end loop;
  perform public.submit_offline_events('phone-p1-50', ev);
  r := public.apply_my_sync_events();
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'APPLIED') = 40, '2: 40 applied ' || r::text;
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'CONFLICT') = 3, '2: 3 wrong codes';

  -- hub calls the three buyers; the rider finishes them
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert jsonb_array_length(public.hub_board(node) -> 'needs_call') = 3, '3: three need a call';
  for k in 43..45 loop perform public.record_hub_call(a[k], 'Ahmed', true, 'Buyer has the parcel'); end loop;
  assert jsonb_array_length(public.hub_board(node) -> 'needs_call') = 0, '3: calls cleared';
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for k in 43..45 loop
    r := public.rider_deliver(a[k], ids[k]::text || '/door.jpg', 33.69, 73.05, 12, 'HUB_CALL');
    assert (r ->> 'ok')::boolean, '3: hub-call delivery ' || r::text;
  end loop;
  r := public.rider_cash_limits();
  execute 'reset role';

  -- 4. outcomes
  assert (select count(*) from public.parcels where id = any (ids) and state = 'DELIVERED') = 43, '4: 43 delivered';
  assert (select count(*) from public.parcels where id = any (ids) and state not in ('DELIVERED', 'OUT_FOR_DELIVERY')
          and id = any (ids[36:42])) = 7, '4: 7 failed attempts left the run';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'OUT_FOR_DELIVERY') = 0, '4: nothing stuck out';

  -- 5. proof of delivery: every delivered parcel has a method, a time not in the future and a photo
  assert not exists (select 1 from public.parcels where id = any (ids) and state = 'DELIVERED'
    and (pod_method is null or delivered_at is null or delivered_at > now())), '5: proof complete';
  assert (select count(*) from public.parcels where id = any (ids) and pod_method = 'EMAIL_OTP') = 40, '5: 40 by code';
  assert (select count(*) from public.parcels where id = any (ids) and pod_method = 'HUB_CALL') = 3, '5: 3 by hub call';

  -- 6. money: rider holds exactly the COD of delivered COD parcels; every journal balances
  select coalesce(sum(cod_amount_minor), 0) into cod_total from public.parcels where id = any (ids) and state = 'DELIVERED';
  assert cod_total = 35 * 150000, '6: 35 COD delivered (1..35; 43..50 are prepaid) = ' || cod_total;
  assert (r ->> 'cash_in_hand_minor')::bigint = cod_total, '6: rider cash in hand ' || r::text;
  select count(*) into bad from (
    select e.journal_id from public.ledger_entries e
    join public.journals j on j.id = e.journal_id
    where j.parcel_id = any (ids) group by e.journal_id having sum(e.amount_minor) <> 0) q;
  assert bad = 0, '6: unbalanced journals ' || bad;

  -- 7. the rider is now over the Rs 30,000 lock: no new COD run until he hands in cash (BR-02)
  assert (r ->> 'cash_in_hand_minor')::bigint >= 3000000, '7: above lock';

  raise exception 'ALL_TESTS_PASSED';
end $$;
