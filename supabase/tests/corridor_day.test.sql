-- T-153: one simulated corridor day, Islamabad -> Rawalpindi, end to end.
-- 40 parcels booked by a seller (30 COD Rs 1,500 + 10 prepaid) -> crated and sealed at ISB ->
-- manifest locked -> received at RWP with seals checked -> 32 sent out with a rider:
-- 28 delivered with the emailed code, 4 failed (buyer unreachable) -> rider hands in cash ->
-- RWP cash day closed -> blind stock count -> seller payout.
-- Done when: zero cash variance and every parcel accounted for.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); fin uuid := gen_random_uuid();
  own uuid := gen_random_uuid(); isb_st uuid := gen_random_uuid(); rwp_st uuid := gen_random_uuid();
  rwp_mgr uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  isb_city uuid; rwp_city uuid; isb uuid; rwp uuid; corr uuid; sel uuid; rs uuid;
  awbs text[] := '{}'; ids uuid[] := '{}'; k int; r jsonb; c text; ev jsonb := '[]';
  cr1 public.crates; cr2 public.crates; m public.manifests; po public.payouts; cid uuid;
  t0 timestamptz := now() - interval '5 minutes'; failed boolean; cod_delivered bigint; v_bad bigint; v_ledger bigint;
begin
  select id into isb_city from public.cities where name = 'Islamabad';
  select id into rwp_city from public.cities where name = 'Rawalpindi';
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into rwp from public.nodes where code = 'RWP-HUB-01';
  select id into corr from public.corridors where origin_node_id = isb and destination_node_id = rwp;
  assert corr is not null, '0: ISB -> RWP corridor seeded';

  insert into auth.users (id, email)
  select u, 'cd' || i || '@example.test' from unnest(array[a1, a2, fin, own, isb_st, rwp_st, rwp_mgr, rider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email)
  select u, 'Corridor Person ' || i, 'cd' || i || '@example.test'
  from unnest(array[a1, a2, fin, own, isb_st, rwp_st, rwp_mgr, rider]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin'), (fin, 'finance');
  insert into public.role_assignments (profile_id, role, node_id)
  values (isb_st, 'hub_staff', isb), (rwp_st, 'hub_staff', rwp), (rwp_mgr, 'hub_manager', rwp);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, rwp, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, d, rd.profile_id || '/' || d || '.jpg', current_date + 365, 'VERIFIED', rwp_mgr, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) d where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Corridor Shop', 'active', 'approved', 'B', isb_city) returning id into sel;
  insert into public.role_assignments (profile_id, role, seller_id) values (own, 'seller_owner', sel);

  -- rate card made by one admin, switched on by another
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 953, 'Corridor day rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- 1. the seller books 40 parcels to Rawalpindi
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for k in 1..40 loop
    r := public.book_parcel('Ahmed ' || k, '+923001234567', 'House ' || k || ', Street 5, Satellite Town', rwp_city,
      800, case when k <= 30 then 150000 else 0 end, 0, 'corridor-day-' || k, 'buyer' || k || '@example.test');
    awbs := array_append(awbs, r ->> 'awb'); ids := array_append(ids, (r ->> 'parcel_id')::uuid);
  end loop;
  execute 'reset role';
  assert (select count(*) from public.parcels where id = any (ids) and service = 'inter_city' and delivery_fee_minor = 22000) = 40,
    '1: 40 inter-city parcels at the account rate';

  -- picked up and received at the Islamabad hub (pickup runs are proven in their own tests)
  update public.parcels set origin_node_id = coalesce(origin_node_id, isb), destination_node_id = coalesce(destination_node_id, rwp)
  where id = any (ids);
  update public.parcels set state = 'CONFIRMED' where id = any (ids);
  update public.parcels set state = 'PICKED' where id = any (ids);
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = any (ids);
  insert into storage.objects (bucket_id, name, owner) select 'pod-photos', x::text || '/door.jpg', rider from unnest(ids) x;

  -- 2. linehaul: two sealed crates of 20, one manifest, locked at departure
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', isb_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into cr1 from public.create_crate(isb, rwp);
  select * into cr2 from public.create_crate(isb, rwp);
  for k in 1..40 loop
    perform public.add_parcel_to_crate(case when k <= 20 then cr1.id else cr2.id end, awbs[k]);
  end loop;
  perform public.seal_crate(cr1.id, 'SEAL-7001');
  perform public.seal_crate(cr2.id, 'SEAL-7002');
  select * into m from public.create_manifest(corr, 'lea-2026', 'Driver Akram', '+923211234567');
  perform public.add_crate_to_manifest(m.id, cr1.id);
  perform public.add_crate_to_manifest(m.id, cr2.id);
  select * into m from public.lock_manifest(m.id);
  execute 'reset role';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'IN_TRANSIT') = 40, '2: 40 on the road';
  -- T-156: the bus company's bilty number on the manifest, shown on public tracking
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.set_manifest_bilty(m.id, 'FM-778812'); exception when insufficient_privilege then failed := true; end;
  assert failed, '2: only the origin hub sets the bilty';
  perform set_config('request.jwt.claims', json_build_object('sub', isb_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.set_manifest_bilty(m.id, 'x') = 'bilty', '2: bilty shape';
  assert public.set_manifest_bilty(m.id, ' fm-778812 ') = 'ok', '2: bilty saved';
  execute 'set local role anon';
  perform set_config('request.headers', '{"cf-connecting-ip":"10.9.9.9"}', true);
  r := public.track_parcel(awbs[1]);
  assert r -> 'linehaul' ->> 'bilty' = 'FM-778812', '2: tracking shows the bilty ' || r::text;
  execute 'reset role';

  -- 3. Rawalpindi receives both crates: seals intact, full count
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.receive_crate(cr1.id, 'SEAL-7001', awbs[1:20]);
  assert (r ->> 'seal_intact')::boolean and (r ->> 'received')::int = 20, '3: crate 1 ' || r::text;
  r := public.receive_crate(cr2.id, 'seal-7002', awbs[21:40]);
  assert (r ->> 'seal_intact')::boolean and (r ->> 'received')::int = 20, '3: crate 2 ' || r::text;
  execute 'reset role';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'DEST_HUB' and current_node_id = rwp) = 40, '3: 40 at RWP';
  assert (select status::text from public.manifests where id = m.id) = 'ARRIVED', '3: manifest arrived';
  assert not exists (select 1 from public.linehaul_exceptions where crate_id in (cr1.id, cr2.id)), '3: no exceptions';

  -- 4. delivery run: 32 out (30 COD + 2 prepaid); 28 delivered with the code, 4 failed
  execute 'set local role authenticated';
  perform public.dispatch_for_delivery(rwp, rider, awbs[1:32]);
  execute 'reset role';
  for k in 1..32 loop
    continue when k between 25 and 28;
    select payload ->> 'code' into c from public.notifications where template = 'delivery_code' and payload ->> 'awb' = awbs[k];
    ev := ev || jsonb_build_array(jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'deliver',
      'client_created_at', t0, 'payload', jsonb_build_object('awb', awbs[k], 'otp', c,
        'photo_path', ids[k]::text || '/door.jpg', 'lat', 33.63, 'lng', 73.07, 'accuracy_m', 12, 'delivered_at', t0)));
  end loop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for k in 25..28 loop perform public.rider_attempt_failed(awbs[k], 'buyer_unreachable', 33.63, 73.07, 15); end loop;
  perform public.submit_offline_events('phone-corridor-day', ev);
  r := public.apply_my_sync_events();
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'APPLIED') = 28, '4: 28 applied ' || r::text;
  r := public.rider_cash_limits();
  execute 'reset role';
  select coalesce(sum(cod_amount_minor), 0) into cod_delivered from public.parcels where id = any (ids) and state = 'DELIVERED';
  assert cod_delivered = 26 * 150000, '4: 26 COD delivered (1..24, 29, 30) = ' || cod_delivered;
  assert (r ->> 'cash_in_hand_minor')::bigint = cod_delivered, '4: rider holds exactly the COD ' || r::text;

  -- 5. cash: the rider hands in everything; the hub's day closes with zero variance
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_cash_deposit(rider, rwp, cod_delivered);
  assert (public.rider_cash_limits(rider) ->> 'cash_in_hand_minor')::bigint = 0, '5: rider holds nothing';
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (public.node_cash_position(rwp) ->> 'expected_minor')::bigint = cod_delivered, '5: hub expects the COD';
  r := public.close_cash_day(rwp, cod_delivered);
  assert public.node_cash_position(rwp) -> 'closed_today' ->> 'status' = 'BALANCED', '5: zero variance ' || r::text;

  -- 6. every parcel accounted for: blind count at RWP matches the 12 still in the hub
  --    (4 failed attempts back from the run + 8 prepaid not yet sent out), nothing missing or extra
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  cid := public.start_stock_count(rwp);
  for k in 25..40 loop
    continue when k between 29 and 32;
    perform public.scan_stock(cid, awbs[k]);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.close_stock_count(cid, null);
  assert (r ->> 'expected')::int = 12 and (r ->> 'counted')::int = 12
     and jsonb_array_length(r -> 'missing') = 0 and jsonb_array_length(r -> 'extra') = 0, '6: stock count ' || r::text;
  execute 'reset role';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'DELIVERED') = 28, '6: 28 delivered';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'ATTEMPT_FAILED' and current_node_id = rwp) = 4, '6: 4 back at RWP';
  assert (select count(*) from public.parcels where id = any (ids) and state = 'DEST_HUB' and current_node_id = rwp) = 8, '6: 8 waiting';
  assert not exists (select 1 from public.parcels where id = any (ids)
    and state not in ('DELIVERED', 'ATTEMPT_FAILED', 'DEST_HUB')), '6: no parcel in any other state';
  assert not exists (select 1 from public.parcels where id = any (ids) and state = 'DELIVERED'
    and (pod_method is null or pod_photo_path is null or delivered_at is null)), '6: proof of delivery complete';

  -- 7. money ties out: every journal balances; the payout equals what the ledger owes for the 28
  select count(*) into v_bad from (
    select e.journal_id from public.ledger_entries e join public.journals j on j.id = e.journal_id
    where j.parcel_id = any (ids) group by e.journal_id having sum(e.amount_minor) <> 0) q;
  assert v_bad = 0, '7: unbalanced journals ' || v_bad;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  po := public.create_seller_payout(sel);
  execute 'reset role';
  assert po.id is not null, '7: payout drafted';
  assert (select count(*) from public.payout_items where payout_id = po.id) = 28, '7: one line per delivered parcel';
  assert not exists (select 1 from public.payout_items i join public.parcels p on p.id = i.parcel_id
    where i.payout_id = po.id and p.state <> 'DELIVERED'), '7: only delivered parcels paid';
  select -coalesce(sum(e.amount_minor), 0) into v_ledger
  from public.ledger_entries e join public.journals j on j.id = e.journal_id
  join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'SELLER_PAYABLE' and a.seller_id = sel and j.parcel_id in (select parcel_id from public.payout_items where payout_id = po.id);
  assert po.amount_minor = v_ledger, '7: payout ' || po.amount_minor || ' = ledger ' || v_ledger;
  assert po.amount_minor < cod_delivered and po.amount_minor > 0, '7: fees taken from the COD';

  raise exception 'ALL_TESTS_PASSED';
end $$;
