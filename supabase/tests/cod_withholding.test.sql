-- T-175/T-176 (ADR 0033): income tax withheld on COD (2% on the Active Taxpayers List, 4% otherwise),
-- sales tax withheld on COD (2%), and deposits of withheld tax with FBR (maker-checker).
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid(); u_hub uuid := gen_random_uuid();
  u_fin uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  s_id uuid; s_other uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid;
  payable_acc uuid; wht_acc uuid; wht_before bigint; v bigint; st jsonb; failed boolean; r text; u_fin2 uuid := gen_random_uuid(); dep uuid;
begin
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'wh' || i || '@example.test' from unnest(array[u_seller, u_rider, u_hub, u_fin, u_other, u_fin2]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Wht Person ' || i from unnest(array[u_seller, u_rider, u_hub, u_fin, u_other, u_fin2]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status) values ('Shop W', 'active') returning id into s_id;
  insert into public.sellers (business_name, status) values ('Shop V', 'active') returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_seller, 'seller_owner', s_id), (u_other, 'seller_owner', s_other);
  insert into public.role_assignments (profile_id, role) values (u_fin, 'finance'), (u_fin2, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;
  wht_acc := private.ledger_account('WHT_PAYABLE', 'PKR');
  wht_before := private.account_balance(wht_acc);
  assert (select atl_status from public.sellers where id = s_id) = 'UNKNOWN', '0: new sellers start unchecked';

  -- p1 seller portal COD Rs 1,500 (unchecked seller -> 4%); p2 prepaid; p3 counter walk-in COD
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'House 1, Street 2', isb_city, 500, 150000, 15000)
  returning id into p1;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Sara', '+923001234568', 'House 3, Street 4', isb_city, 500, 0, 15000)
  returning id into p2;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'counter', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', isb_city, 500, 100000, 25000)
  returning id into p3;
  update public.parcels set state = 'CONFIRMED' where id in (p1, p2, p3);
  update public.parcels set state = 'PICKED' where id in (p1, p2, p3);
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id in (p1, p2, p3);
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id in (p1, p2, p3);
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now()
  where id in (p1, p2, p3);

  -- A. 4% on the unchecked seller's COD; nothing on prepaid or counter walk-in
  assert (select amount_minor from public.cod_withholdings where parcel_id = p1 and kind = 'income_tax') = 6000, 'A: 4% of Rs 1,500 = Rs 60';
  assert (select rate_bps from public.cod_withholdings where parcel_id = p1 and kind = 'income_tax') = 400, 'A: non-ATL rate';
  assert (select amount_minor from public.cod_withholdings where parcel_id = p1 and kind = 'sales_tax') = 3000, 'A: sales tax 2% = Rs 30';
  assert not exists (select 1 from public.cod_withholdings where parcel_id in (p2, p3)), 'A: prepaid and counter not withheld';
  assert private.account_balance(wht_acc) - wht_before = -9000, 'A: Rs 90 owed to FBR';
  assert (select sum(e.amount_minor) from public.ledger_entries e join public.journals j on j.id = e.journal_id
          where j.idempotency_key like 'wht:' || p1::text || ':%') = 0, 'A: journal balances';
  select p into v from (select private.parcel_seller_net(x) p from public.parcels x where x.id = p1) q;
  assert v = 150000 - 15000 - 6000 - 3000, 'A: seller net subtracts both taxes withheld: ' || v;

  -- B. only finance or admin sets the tax status; an active taxpayer needs an NTN
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.set_seller_tax_status(s_id, '1234567', 'ACTIVE'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: seller cannot mark himself active';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.set_seller_tax_status(s_id, null, 'ACTIVE') = 'ntn_required', 'B: NTN required';
  assert public.set_seller_tax_status(s_id, '12', 'ACTIVE') = 'ntn', 'B: NTN shape';
  assert public.set_seller_tax_status(s_id, '1234567-8', 'ACTIVE') = 'ok', 'B: saved';
  execute 'reset role';
  assert exists (select 1 from public.audit_log where action = 'seller.tax_status' and entity_id = s_id::text), 'B: audited';

  -- C. after the check the seller pays 2%; earlier parcels keep their rate
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Zara', '+923001234570', 'House 7, Street 8', isb_city, 500, 250000, 15000)
  returning id into p4;
  update public.parcels set state = 'CONFIRMED' where id = p4;
  update public.parcels set state = 'PICKED' where id = p4;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p4;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id = p4;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p4;
  assert (select amount_minor from public.cod_withholdings where parcel_id = p4 and kind = 'income_tax') = 5000, 'C: 2% of Rs 2,500 = Rs 50';
  assert (select amount_minor from public.cod_withholdings where parcel_id = p4 and kind = 'sales_tax') = 5000, 'C: sales tax stays 2%';
  assert (select amount_minor from public.cod_withholdings where parcel_id = p1 and kind = 'income_tax') = 6000, 'C: p1 unchanged';

  -- D. statement for finance; sellers see only their own deductions
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  st := public.wht_statement(current_date - 1, current_date + 1);
  assert (st ->> 'total_withheld_minor')::bigint >= 19000, 'D: total includes both parcels ' || st::text;
  assert (st -> 'by_kind' -> 'sales_tax' ->> 'outstanding_minor')::bigint >= 8000, 'D: sales tax outstanding';
  assert exists (select 1 from jsonb_array_elements(st -> 'rows') x where x ->> 'seller' = 'Shop W' and (x ->> 'rate_bps')::int = 400
                 and (x ->> 'withheld_minor')::bigint = 6000), 'D: 4% row';
  assert exists (select 1 from jsonb_array_elements(st -> 'rows') x where x ->> 'seller' = 'Shop W' and (x ->> 'rate_bps')::int = 200
                 and x ->> 'kind' = 'income_tax' and x ->> 'ntn' = '1234567-8'), 'D: 2% income tax row with NTN';

  -- E. deposit with FBR: one finance person records, another approves; the payable comes down
  assert public.record_wht_deposit('income_tax', current_date - 1, current_date, 'CPR-0001', 999999999, current_date) = 'more_than_withheld', 'E: cannot deposit more than withheld';
  assert public.record_wht_deposit('income_tax', current_date, current_date - 1, 'CPR-0001', 1000, current_date) = 'dates', 'E: dates';
  assert public.record_wht_deposit('income_tax', current_date - 1, current_date, 'x', 1000, current_date) = 'cpr', 'E: CPR shape';
  assert public.record_wht_deposit('income_tax', current_date - 1, current_date, 'IT-2026-000123', 11000, current_date) = 'ok', 'E: recorded';
  assert public.record_wht_deposit('income_tax', current_date - 1, current_date, 'IT-2026-000123', 1000, current_date) = 'duplicate', 'E: one CPR once';
  select id into dep from public.wht_deposits where cpr_number = 'IT-2026-000123';
  assert public.approve_wht_deposit(dep) = 'same_person', 'E: maker cannot approve';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  wht_before := (public.wht_statement(current_date, current_date) ->> 'payable_balance_minor')::bigint;
  assert public.approve_wht_deposit(dep) = 'ok', 'E: approved by a second person';
  assert public.approve_wht_deposit(dep) = 'not_pending', 'E: once';
  st := public.wht_statement(current_date - 1, current_date + 1);
  assert (st ->> 'payable_balance_minor')::bigint = wht_before - 11000, 'E: payable down by the deposit';
  assert (st -> 'by_kind' -> 'income_tax' ->> 'outstanding_minor')::bigint >= 0, 'E: never negative';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.cod_withholdings) = 0, 'D: other seller sees none';
  failed := false;
  begin perform public.wht_statement(current_date, current_date); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: statement is finance only';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.cod_withholdings) = 4, 'D: seller sees his four (two parcels, two taxes)';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
