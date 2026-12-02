-- T-060 walk-in booking and payment at the counter. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); agent uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  rider_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; isb_node uuid; rwp_node uuid; j jsonb; r jsonb; p public.parcels; failed boolean; n bigint; total bigint;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  select id into rwp_node from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email)
  select u, 'cw' || i || '@example.test' from unnest(array[a1, a2, agent, other, rider_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Counter Test ' || i from unnest(array[a1, a2, agent, other, rider_u]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (agent, 'counter_agent', isb_node), (other, 'counter_agent', rwp_node);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 910, 'Counter test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- 1. cash booking at the counter: walk-in rate, PICKED at the counter, receipt number
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.counter_book(isb_node, 'Bilal', '+923221234567', 'Ahmed', '+923001234567', 'House 1, Street 7', rwp,
         800, 0, 'cash', 'counter-test-0001', 'buyer@example.test');
  total := (j ->> 'total_minor')::bigint;
  assert total >= 35000 and (j ->> 'receipt_no') is not null, 'booked: ' || j::text;
  r := public.counter_book(isb_node, 'Bilal', '+923221234567', 'Ahmed', '+923001234567', 'House 1, Street 7', rwp,
         800, 0, 'cash', 'counter-test-0001');
  assert (r ->> 'repeat')::boolean and r ->> 'awb' = j ->> 'awb', 'same key returns the first booking';
  execute 'reset role';
  select * into p from public.parcels where awb = j ->> 'awb';
  assert p.state = 'PICKED' and p.booked_via = 'counter' and p.prepaid_at_counter and p.cod_amount_minor = 0, 'parcel';
  assert p.sender_name = 'Bilal' and p.origin_node_id = isb_node, 'sender and origin';
  assert not exists (select 1 from public.buyer_links where parcel_id = p.id), 'no buyer link for counter parcels';
  select sum(e.amount_minor) into n from public.ledger_entries e join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'NODE_CASH' and a.node_id = isb_node and e.journal_id = (select journal_id from public.counter_transactions where parcel_id = p.id);
  assert n = total, 'outlet cash up by the total';
  select sum(e.amount_minor) into n from public.ledger_entries e
  where e.journal_id = (select journal_id from public.counter_transactions where parcel_id = p.id);
  assert n = 0, 'journal balanced';

  -- 2. delivery of a prepaid parcel posts no fee again (decision 2)
  update public.parcels set state = 'IN_HUB' where id = p.id;
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p.id;
  update public.parcels set state = 'DELIVERED', pod_method = 'HUB_CALL', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.6, pod_lng = 73.0, pod_accuracy_m = 10, pod_receiver_name = 'Ahmed', pod_call_log_id = 'c1', delivered_at = now()
  where id = p.id;
  assert not exists (select 1 from public.journals where parcel_id = p.id and kind = 'parcel_delivered'), 'no second fee posting';

  -- 3. wallet payment needs provider + transaction ID; goes to the company account; ID used once
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.counter_book(isb_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb,
          400, 0, 'wallet', 'counter-test-0002');
  exception when check_violation then failed := sqlerrm = 'WALLET_DETAILS_REQUIRED'; end;
  assert failed, 'wallet details required';
  j := public.counter_book(isb_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb,
         400, 0, 'wallet', 'counter-test-0003', null, 'jazzcash', 'tx-12345678');
  assert j ->> 'method' = 'wallet', 'wallet booked';
  failed := false;
  begin perform public.counter_book(isb_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb,
          400, 0, 'wallet', 'counter-test-0004', null, 'jazzcash', 'TX-12345678');
  exception when unique_violation then failed := true; end;
  assert failed, 'same wallet transaction ID cannot be used twice';

  -- 4. receipt: same node only; another outlet cannot read it; sender required; no COD path exists
  r := public.counter_receipt(j ->> 'awb');
  assert r ->> 'wallet_ref' = 'TX-12345678' and r ->> 'sender_name' = 'Bilal', 'receipt';
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.counter_receipt(j ->> 'awb'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'other outlet blocked';
  failed := false;
  begin perform public.counter_book(isb_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3', isb, 400, 0, 'cash', 'counter-test-0005');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'cannot book for another outlet';
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.counter_book(isb_node, '', '0300', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 'cash', 'counter-test-0006');
  exception when check_violation then failed := sqlerrm = 'SENDER_REQUIRED'; end;
  assert failed, 'sender required';
  -- 5. a seller cannot use the counter function
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.counter_book(isb_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 'cash', 'counter-test-0007');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'non-staff blocked';

  raise exception 'ALL_TESTS_PASSED';
end $$;
