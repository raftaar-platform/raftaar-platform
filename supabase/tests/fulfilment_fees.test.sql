-- T-309 (ADR 0036): advance before bins; monthly fees from the advance first, then from COD.
-- Reproduces the approved price-card example: 300 orders, 10 bins, 300 units in = Rs 12,500.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  fi uuid := gen_random_uuid(); st uuid := gen_random_uuid(); su uuid := gen_random_uuid();
  isb uuid; city uuid; sel uuid; sku uuid; b uuid; r jsonb; i int; o uuid; p uuid;
  m0 date := (date_trunc('month', current_date) - interval '1 month')::date;
  payable_before bigint; payable_after bigint;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (fi, 'fee-fi@example.test'), (st, 'fee-st@example.test'), (su, 'fee-su@example.test');
  insert into public.profiles (id, full_name) values (fi, 'Fee Finance'), (st, 'Fee Staff'), (su, 'Fee Seller') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Ahmed Fee Store', 'active', 'approved', city) returning id into sel;
  insert into public.role_assignments (profile_id, role) values (fi, 'finance');
  insert into public.role_assignments (profile_id, role, node_id) values (st, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role, seller_id) values (su, 'seller_owner', sel);

  execute 'set local role authenticated';
  -- A. no bin without the advance; advance covers a month of bins + Rs 1,000
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.add_fulfilment_bin(isb, 'FEE-01', 'BIN') = 'ok', 'A: bin';
  select id into b from public.fulfilment_bins where node_id = isb and code = 'FEE-01';
  assert public.assign_fulfilment_bin(b, sel) = 'advance', 'A: advance first';
  begin perform public.record_fulfilment_advance(sel, 120000, 'ADV-1'); assert false, 'A: finance only';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.record_fulfilment_advance(sel, 110000, 'adv-1') = 'ok', 'A: advance Rs 1,100';
  assert public.record_fulfilment_advance(sel, 110000, 'ADV-1') = 'ok', 'A: same transfer twice is one';
  assert public.record_fulfilment_advance(sel, 5000, 'ADV-1') = 'reference_used', 'A: reference reuse';
  assert (public.fulfilment_advance_status(sel) ->> 'left_minor')::bigint = 110000, 'A: balance';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.assign_fulfilment_bin(b, sel) = 'advance', 'A: Rs 1,100 < Rs 1,200';
  perform set_config('request.jwt.claims', json_build_object('sub', fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.record_fulfilment_advance(sel, 10000, 'ADV-2') = 'ok', 'A: top up';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.assign_fulfilment_bin(b, sel) = 'ok', 'A: bin given';

  -- B. last month as in the approved example: 10 bins all month, 300 units in, 300 single-item orders
  execute 'reset role';
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'TEE', 'Tee') returning id into sku;
  update public.fulfilment_bin_holds set started_on = m0 - 60 where bin_id = b;
  for i in 2..10 loop
    insert into public.fulfilment_bins (node_id, code, seller_id) values (isb, 'FEE-' || lpad(i::text, 2, '0'), sel) returning id into o;
    insert into public.fulfilment_bin_holds (bin_id, seller_id, started_on) values (o, sel, m0 - 60);
  end loop;
  insert into public.fulfilment_moves (sku_id, bin_id, kind, qty, receipt_ref, at) values (sku, b, 'RECEIVE', 300, 'DN-1', m0 + 2);
  for i in 1..300 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
      origin_node_id, destination_node_id, current_node_id)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
      city, 500, 'PKR', 0, 15000, isb, isb, isb) returning id into p;
    insert into public.fulfilment_orders (seller_id, node_id, reference, packaging, status, parcel_id, packed_at)
    values (sel, isb, 'O-' || i, 'SELLER', 'PACKED', p, m0 + 5) returning id into o;
    insert into public.fulfilment_order_lines (order_id, sku_id, qty) values (o, sku, 1);
  end loop;
  select coalesce(sum(e.amount_minor), 0) into payable_before from public.ledger_entries e
    join public.ledger_accounts a on a.id = e.account_id where a.type = 'SELLER_PAYABLE' and a.seller_id = sel;

  -- C. finance posts last month: Rs 12,500, Rs 1,200 from the advance, Rs 11,300 from COD
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.post_fulfilment_fees(sel, current_date) ->> 'result' = 'month_not_finished', 'C: month open';
  r := public.post_fulfilment_fees(sel, m0);
  assert r ->> 'result' = 'ok' and (r ->> 'fee_minor')::bigint = 1250000, 'C: example total ' || r::text;
  assert (r ->> 'from_prepaid')::bigint = 120000 and (r ->> 'from_cod')::bigint = 1130000, 'C: split ' || r::text;
  assert public.post_fulfilment_fees(sel, m0) ->> 'result' = 'already_posted', 'C: once';
  assert (public.fulfilment_advance_status(sel) ->> 'left_minor')::bigint = 0, 'C: advance used';
  execute 'reset role';
  select coalesce(sum(e.amount_minor), 0) into payable_after from public.ledger_entries e
    join public.ledger_accounts a on a.id = e.account_id where a.type = 'SELLER_PAYABLE' and a.seller_id = sel;
  assert payable_after - payable_before = 1130000, 'C: COD payable reduced by Rs 11,300';

  -- D. the seller sees the posting, not other sellers'
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select from_cod from public.fulfilment_fee_postings where seller_id = sel) = 1130000, 'D: seller sees it';
  begin perform public.post_fulfilment_fees(sel, m0); assert false, 'D: seller cannot post';
  exception when insufficient_privilege then null; end;

  raise exception 'ALL_TESTS_PASSED';
end $$;
