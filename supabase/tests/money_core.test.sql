-- T-022 money core tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
-- Balance checks are deferred to commit in production; here they are made
-- immediate so the test sees them before the final rollback.

do $$
declare
  u_seller uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid();
  u_hub uuid := gen_random_uuid();    u_fin1 uuid := gen_random_uuid(); u_fin2 uuid := gen_random_uuid();
  s_id uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; pay uuid; req uuid;
  jid bigint; jid2 bigint; n int; total bigint; failed boolean;
  payable_acc uuid; rider_acc uuid; node_acc uuid;
  pr public.payouts%rowtype;
begin
  -- COD income tax withholding (T-175) is tested in cod_withholding.test.sql; this test checks the amounts without it (rolled back).
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  insert into storage.objects (bucket_id, name) values ('payout-slips', 'slips/pay-1.jpg');
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';

  insert into auth.users (id, email)
  select u, 'm' || i || '@example.test'
  from unnest(array[u_seller, u_rider, u_hub, u_fin1, u_fin2]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Money Person ' || i
  from unnest(array[u_seller, u_rider, u_hub, u_fin1, u_fin2]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Shop M', 'active') returning id into s_id;
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  -- T-073: riders need verified documents before they can be active
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = any(array[u_rider]);
  update public.riders set active = true where profile_id = any(array[u_rider]);
  insert into public.role_assignments (profile_id, role, seller_id) values (u_seller, 'seller_owner', s_id);
  insert into public.role_assignments (profile_id, role, node_id) values (u_hub, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role) values (u_fin1, 'finance'), (u_fin2, 'finance');

  -- COD parcel: PKR 2,500.00 COD, PKR 230.00 fee
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
      destination_node_id, receiver_name, receiver_phone, receiver_email, receiver_address,
      receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567',
      'buyer@example.test', 'House 1, Street 2', isb_city, 500, 250000, 23000)
  returning id into p1;
  update public.parcels set state = 'CONFIRMED' where id = p1;
  update public.parcels set state = 'PICKED' where id = p1;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id = p1;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now()
  where id = p1;

  -- delivery posted one balanced journal
  select id into jid from public.journals where idempotency_key = 'delivered:' || p1::text;
  assert jid is not null, 'delivery posts a journal';
  select sum(amount_minor), count(*) into total, n from public.ledger_entries where journal_id = jid;
  assert total = 0 and n = 4, 'journal balances with 4 lines (COD + fee)';

  select id into rider_acc from public.ledger_accounts where type = 'RIDER_CASH' and rider_id = u_rider;
  select id into payable_acc from public.ledger_accounts where type = 'SELLER_PAYABLE' and seller_id = s_id;
  assert private.account_balance(rider_acc) = 250000, 'rider holds the COD';
  assert private.account_balance(payable_acc) = -227000, 'seller is owed COD minus fee (2,270.00)';
  assert private.rider_cash_status(u_rider) = 'OK', 'below warning level';

  -- idempotency: posting again with the same key does nothing
  jid2 := private.post_journal('parcel_delivered', 'PKR', '[]'::jsonb, p1, null, null, 'delivered:' || p1::text);
  assert jid2 = jid, 'same key returns the existing journal';
  select count(*) into n from public.ledger_entries where journal_id = jid; assert n = 4, 'no double posting';

  -- an unbalanced journal is refused
  failed := false;
  begin
    perform private.post_journal('test_bad', 'PKR',
      jsonb_build_array(jsonb_build_object('account', rider_acc, 'amount', 100)));
  exception when check_violation then failed := true; end;
  assert failed, 'unbalanced journal refused';

  -- ledger is append-only
  failed := false;
  begin
    update public.ledger_entries set amount_minor = 1 where journal_id = jid;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'ledger entries cannot be edited';
  failed := false;
  begin
    delete from public.journals where id = jid;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'journals cannot be deleted';

  -- BR-02 thresholds: push cash to 25,500 (WARN) then 30,500 (LOCKED) with test journals
  perform private.post_journal('test_cash', 'PKR', jsonb_build_array(
    jsonb_build_object('account', rider_acc, 'amount', 2300000),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', 'PKR'), 'amount', -2300000)));
  assert private.rider_cash_status(u_rider) = 'WARN', 'warn at 25,000';
  perform private.post_journal('test_cash', 'PKR', jsonb_build_array(
    jsonb_build_object('account', rider_acc, 'amount', 500000),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', 'PKR'), 'amount', -500000)));
  assert private.rider_cash_status(u_rider) = 'LOCKED', 'locked at 30,000';

  -- a locked rider gets no COD pickup jobs, but still gets non-COD jobs
  insert into public.rider_presence (rider_id, online, lat, lng) values (u_rider, true, 33.7294, 73.0758);
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat, pickup_lng,
      drop_address, drop_city_id, weight_grams, cod_amount_minor, pricing_mode, official_price_minor)
  values ('PK', u_seller, 'House 1, F-6', 33.7294, 73.0758, 'Shop 2, G-9', isb_city, 1000, 100000, 'OFFICIAL', 20000)
  returning id into req;
  select count(*) into n from private.eligible_riders(req, 3000); assert n = 0, 'locked rider excluded from COD job';
  insert into public.pickup_requests (country_code, requester_id, pickup_address, pickup_lat, pickup_lng,
      drop_address, drop_city_id, weight_grams, pricing_mode, official_price_minor)
  values ('PK', u_seller, 'House 1, F-6', 33.7294, 73.0758, 'Shop 2, G-9', isb_city, 1000, 'OFFICIAL', 20000)
  returning id into req;
  select count(*) into n from private.eligible_riders(req, 3000); assert n = 1, 'locked rider still gets non-COD job';

  -- cash deposit at the hub
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.record_cash_deposit(u_rider, isb, 1000);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'only staff at the node can take deposits';

  perform set_config('request.jwt.claims', json_build_object('sub', u_hub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.record_cash_deposit(u_rider, isb, 99999999);
  exception when check_violation then failed := true; end;
  assert failed, 'cannot deposit more than the rider holds';
  perform public.record_cash_deposit(u_rider, isb, 3050000);
  execute 'reset role';

  assert private.rider_cash_minor(u_rider) = 0, 'rider cash cleared after deposit';
  assert private.rider_cash_status(u_rider) = 'OK', 'lock released after deposit';
  select id into node_acc from public.ledger_accounts where type = 'NODE_CASH' and node_id = isb;
  assert private.account_balance(node_acc) = 3050000, 'hub now holds the cash';

  -- payout with maker-checker and slip proof
  insert into public.payouts (seller_id, currency, amount_minor, due_by)
  values (s_id, 'PKR', 227000, now() + interval '24 hours') returning id into pay;
  insert into public.payout_items (payout_id, parcel_id, amount_minor) values (pay, p1, 227000);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin
    perform public.approve_payout(pay);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller cannot approve a payout';

  perform set_config('request.jwt.claims', json_build_object('sub', u_fin1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.approve_payout(pay);
  failed := false;
  begin
    perform public.mark_payout_paid(pay, 'TXN-123', 'slips/pay-1.jpg', '4417');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'approver cannot also mark paid (maker-checker)';

  perform set_config('request.jwt.claims', json_build_object('sub', u_fin2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into pr from public.mark_payout_paid(pay, 'TXN-123', 'slips/pay-1.jpg', '4417');
  assert pr.status = 'PAID' and pr.bank_transaction_id = 'TXN-123' and pr.source_account_last4 = '4417',
    'payout paid with slip, transaction ID and source account';

  -- seller sees own payout and payable, not journals or the rider's cash
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.payouts where id = pay and slip_path is not null; assert n = 1, 'seller sees the payout slip';
  select count(*) into n from public.ledger_accounts; assert n = 1, 'seller sees only own ledger account';
  select count(*) into n from public.journals; assert n = 0, 'seller cannot read journals';

  perform set_config('request.jwt.claims', json_build_object('sub', u_rider, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.ledger_accounts; assert n = 1, 'rider sees only own cash account';
  select count(*) into n from public.payouts; assert n = 0, 'rider sees no payouts';
  execute 'reset role';

  assert private.account_balance(payable_acc) = 0, 'seller fully paid';

  -- the whole ledger still sums to zero
  select coalesce(sum(amount_minor), 0) into total from public.ledger_entries;
  assert total = 0, 'trial balance is zero';

  raise exception 'ALL_TESTS_PASSED';
end $$;
