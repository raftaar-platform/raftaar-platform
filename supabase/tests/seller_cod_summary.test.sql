-- T-109 seller COD view, on top of the T-032 payout fixture (same parcels and amounts).
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid(); u_hub uuid := gen_random_uuid();
  u_fin uuid := gen_random_uuid();
  s_id uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid;
  po public.payouts%rowtype; n int; payable_acc uuid; owed bigint; j jsonb; u_other uuid := gen_random_uuid();
begin
  -- COD income tax withholding (T-175) is tested in cod_withholding.test.sql; this test checks the amounts without it (rolled back).
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'po' || i || '@example.test' from unnest(array[u_seller, u_rider, u_hub, u_fin]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Payout Person ' || i from unnest(array[u_seller, u_rider, u_hub, u_fin]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Shop P', 'active') returning id into s_id;
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;
  insert into public.role_assignments (profile_id, role, node_id) values (u_hub, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role) values (u_fin, 'finance');
  insert into public.role_assignments (profile_id, role, seller_id) values (u_seller, 'seller_owner', s_id);
  insert into auth.users (id, email) values (u_other, 'po-other@example.test');
  insert into public.profiles (id, full_name) values (u_other, 'Other Person');

  -- p1 COD 2,500: charges 450 + 50 + 80 -> seller gets 1,920
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor, price_breakdown)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'b1@example.test',
      'House 1, Street 2', isb_city, 900, 250000, 45000,
      '{"delivery_fee_minor":45000,"cod_fee_minor":5000,"insurance_minor":0,"tax_bps":1600,"tax_minor":8000,"total_minor":58000}')
  returning id into p1;
  -- p2 COD 1,000, old style (no breakdown): fee 300 -> 700
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Sara', '+923001234568', 'b2@example.test',
      'House 3, Street 4', isb_city, 400, 100000, 30000)
  returning id into p2;
  -- p3 prepaid, insured: 300 + 50 + 56 -> seller owes 406
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor, price_breakdown)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'b3@example.test',
      'House 5, Street 6', isb_city, 400, 0, 30000,
      '{"delivery_fee_minor":30000,"cod_fee_minor":0,"insurance_minor":5000,"tax_bps":1600,"tax_minor":5600,"total_minor":40600}')
  returning id into p3;
  -- p4 returned to seller: return fee = delivery fee 300 -> seller owes 300
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Bilal', '+923001234570', 'b4@example.test',
      'House 7, Street 8', isb_city, 400, 150000, 30000)
  returning id into p4;

  update public.parcels set state = 'CONFIRMED' where id in (p1, p2, p3, p4);
  update public.parcels set state = 'PICKED' where id in (p1, p2, p3, p4);
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id in (p1, p2, p3, p4);
  update public.parcels set state = 'RTO_INITIATED' where id = p4;
  update public.parcels set state = 'RTO_DELIVERED' where id = p4;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id in (p1, p2, p3);
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() - interval '2 hours'
  where id = p1;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() - interval '1 hour'
  where id in (p2, p3);

  -- rule 3: return fee posted to the ledger
  assert exists (select 1 from public.journals where idempotency_key = 'returned:' || p4::text),
    'returned parcel posts a return-fee journal';
  select id into payable_acc from public.ledger_accounts where type = 'SELLER_PAYABLE' and seller_id = s_id;
  -- ledger: 1,920 + 700 - 406 - 300 = 1,914 owed to the seller
  assert private.account_balance(payable_acc) = -191400, 'ledger owes the seller 1,914.00';

  -- only finance can make payouts
  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.create_seller_payout(s_id);
    assert false, 'hub staff must not create payouts';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- rule 2: no cash deposited yet -> only p3 and p4 are payable (-706) -> nothing to pay
  select count(*) into n from private.payable_items(s_id);
  assert n = 2, 'COD parcels wait for the rider''s deposit';
  po := public.create_seller_payout(s_id);
  assert po.id is null, 'negative balance: no payout, carried forward';

  -- rider deposits 2,500: clears p1 (delivered first), not yet p2
  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_cash_deposit(u_rider, isb, 250000);
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- T-109: after the first deposit the seller sees p1 ready, p2 waiting for cash, p3/p4 settled as charges
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated')::text, true);
  j := public.my_cod_summary();
  assert (j ->> 'owed_minor')::bigint = 191400, 'owed matches the ledger: ' || (j ->> 'owed_minor');
  assert (j ->> 'ready_minor')::bigint = 121400, 'ready = p1 + p3 + p4';
  assert (select count(*) from jsonb_array_elements(j -> 'parcels') e where e ->> 'stage' = 'waiting_cash') = 1, 'p2 waits for cash';
  assert (select e ->> 'net_minor' from jsonb_array_elements(j -> 'parcels') e where e ->> 'stage' = 'waiting_cash') = '70000', 'p2 net 700';
  assert jsonb_array_length(j -> 'payouts') = 0, 'no payouts yet';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- rule 5: seller on hold -> no payout
  update public.sellers set payout_hold_until = now() + interval '7 days' where id = s_id;
  po := public.create_seller_payout(s_id);
  assert po.id is null, 'held seller gets no payout';
  update public.sellers set payout_hold_until = null where id = s_id;

  -- payout: 1,920 - 406 - 300 = 1,214.00, three items, due in 24 hours
  po := public.create_seller_payout(s_id);
  assert po.amount_minor = 121400, 'payout is COD minus charges, net of what the seller owes (1,214.00)';
  assert po.status = 'DRAFT' and po.due_by between now() + interval '23 hours' and now() + interval '25 hours',
    'draft, due within 24 hours';
  select count(*) into n from public.payout_items where payout_id = po.id;
  assert n = 3, 'p1, p3 and p4 are in the payout; p2 waits for its cash';

  -- rule 6: minimum. Rider deposits the last 1,000 -> p2 (700) becomes payable
  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_cash_deposit(u_rider, isb, 100000);
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  update public.money_settings set payout_min_minor = 80000 where country_code = 'PK';
  po := public.create_seller_payout(s_id);
  assert po.id is null, '700 is below a minimum of 800: waits';
  update public.money_settings set payout_min_minor = 50000 where country_code = 'PK';
  po := public.create_seller_payout(s_id);
  assert po.amount_minor = 70000, 'above the Rs 500 minimum: paid';

  -- nothing is paid twice
  select count(*) into n from private.payable_items(s_id);
  assert n = 0, 'every parcel is in exactly one payout';

  -- T-109: after both payouts the seller sees them, and nothing is "ready" any more
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated')::text, true);
  j := public.my_cod_summary();
  assert (j ->> 'ready_minor')::bigint = 0, 'nothing left to batch';
  assert (j ->> 'in_payout_minor')::bigint = 191400, 'two draft payouts: 1,214 + 700';
  assert jsonb_array_length(j -> 'payouts') = 2, 'two payouts listed';
  assert (select count(*) from jsonb_array_elements(j -> 'parcels') e where e ->> 'stage' = 'in_payout') = 4, 'all four in a payout';

  -- someone else cannot read this seller's money
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  begin
    perform public.my_cod_summary(s_id);
    raise exception 'other user read the summary';
  exception when insufficient_privilege then null;
  end;

  raise exception 'ALL_TESTS_PASSED';
end $$;
