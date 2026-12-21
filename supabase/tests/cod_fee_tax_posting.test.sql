-- T-032 posting of COD fee, insurance and tax at delivery. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid(); u_hub uuid := gen_random_uuid();
  s_id uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; p3 uuid; jid bigint; n int; total bigint;
  payable_acc uuid; tax_acc uuid; revenue_acc uuid; rev_before bigint;
begin
  -- COD income tax withholding (T-175) is tested in cod_withholding.test.sql; this test checks the amounts without it (rolled back).
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'tx' || i || '@example.test' from unnest(array[u_seller, u_rider, u_hub]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Tax Person ' || i from unnest(array[u_seller, u_rider, u_hub]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Shop T', 'active') returning id into s_id;
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;

  revenue_acc := private.ledger_account('DELIVERY_REVENUE', 'PKR');
  rev_before := private.account_balance(revenue_acc);

  -- p1: COD Rs 2,500. Booked: delivery Rs 450, COD fee Rs 50, insurance Rs 0, tax 16% = Rs 80, total Rs 580
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor, price_breakdown)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'buyer@example.test',
      'House 1, Street 2', isb_city, 900, 250000, 45000,
      '{"delivery_fee_minor":45000,"cod_fee_minor":5000,"insurance_minor":0,"tax_bps":1600,"tax_minor":8000,"total_minor":58000}')
  returning id into p1;
  -- p2: prepaid, insured. Delivery Rs 300, insurance Rs 50, tax Rs 56, total Rs 406
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor, price_breakdown)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Sara', '+923001234568', 'buyer2@example.test',
      'House 3, Street 4', isb_city, 400, 0, 30000,
      '{"delivery_fee_minor":30000,"cod_fee_minor":0,"insurance_minor":5000,"tax_bps":1600,"tax_minor":5600,"total_minor":40600}')
  returning id into p2;
  -- p3: old parcel with no stored breakdown: posts exactly as before
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'buyer3@example.test',
      'House 5, Street 6', isb_city, 400, 100000, 30000)
  returning id into p3;

  update public.parcels set state = 'CONFIRMED' where id in (p1, p2, p3);
  update public.parcels set state = 'PICKED' where id in (p1, p2, p3);
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id in (p1, p2, p3);
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id in (p1, p2, p3);
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now()
  where id in (p1, p2, p3);

  select id into jid from public.journals where idempotency_key = 'delivered:' || p1::text;
  select sum(amount_minor), count(*) into total, n from public.ledger_entries where journal_id = jid;
  assert total = 0 and n = 8, 'COD parcel: balanced journal with COD, fee, COD fee and tax lines';

  select id into jid from public.journals where idempotency_key = 'delivered:' || p2::text;
  select sum(amount_minor), count(*) into total, n from public.ledger_entries where journal_id = jid;
  assert total = 0 and n = 6, 'prepaid insured parcel: fee, insurance and tax lines';

  select id into jid from public.journals where idempotency_key = 'delivered:' || p3::text;
  select sum(amount_minor), count(*) into total, n from public.ledger_entries where journal_id = jid;
  assert total = 0 and n = 4, 'parcel without breakdown posts as before';

  select id into payable_acc from public.ledger_accounts where type = 'SELLER_PAYABLE' and seller_id = s_id;
  -- owed: p1 2,500 - 580 = 1,920; p2 -406; p3 1,000 - 300 = 700. Total 2,214.00 owed to the seller
  assert private.account_balance(payable_acc) = -221400, 'seller is owed COD minus every booked charge (2,214.00)';

  select id into tax_acc from public.ledger_accounts where type = 'TAX_PAYABLE' and currency = 'PKR';
  assert private.account_balance(tax_acc) = -13600, 'tax collected for the government (80 + 56)';
  -- revenue: 450 + 50 + 300 + 50 + 300 = 1,150.00
  assert private.account_balance(revenue_acc) - rev_before = -115000, 'revenue gets fees, COD fee and insurance';

  raise exception 'ALL_TESTS_PASSED';
end $$;
