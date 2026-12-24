-- T-308 (ADR 0036): seller stock at a main hub. Stock count matches; an order is picked from the
-- bins all-or-nothing, packed onto the seller's own parcel; sellers see only their own stock.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  st uuid := gen_random_uuid(); mg uuid := gen_random_uuid(); fi uuid := gen_random_uuid(); su uuid := gen_random_uuid(); su2 uuid := gen_random_uuid();
  isb uuid; city uuid; sel uuid; sel2 uuid; b1 uuid; b2 uuid; sku uuid; sku2 uuid; o1 uuid; o2 uuid;
  awb1 text; awb2 text; r jsonb; mon date := date_trunc('month', current_date)::date;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (fi, 'ff-fi@example.test'), (st, 'ff-st@example.test'), (mg, 'ff-mg@example.test'),
    (su, 'ff-s1@example.test'), (su2, 'ff-s2@example.test');
  insert into public.profiles (id, full_name) values (fi, 'FF Finance'), (st, 'FF Staff'), (mg, 'FF Manager'), (su, 'FF Seller'), (su2, 'FF Seller 2')
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Ahmed Store', 'active', 'approved', city) returning id into sel;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Other Store', 'active', 'approved', city) returning id into sel2;
  insert into public.role_assignments (profile_id, role, node_id) values (st, 'hub_staff', isb), (mg, 'hub_manager', isb);
  insert into public.role_assignments (profile_id, role) values (fi, 'finance');
  insert into public.role_assignments (profile_id, role, seller_id) values (su, 'seller_owner', sel), (su2, 'seller_owner', sel2);
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
    receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
    origin_node_id, destination_node_id, current_node_id)
  values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
    city, 500, 'PKR', 0, 15000, isb, isb, isb) returning awb into awb1;
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
    receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
    origin_node_id, destination_node_id, current_node_id)
  values ('PK', sel2, 'seller_portal', 'intra_city', 'Sana', '+923111234567', 'Flat 3, Blue Area',
    city, 500, 'PKR', 0, 15000, isb, isb, isb) returning awb into awb2;

  execute 'set local role authenticated';
  -- A. seller lists SKUs
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.save_fulfilment_sku(sel, 'TSHIRT-M', 'Cotton T-shirt M') = 'ok', 'A: sku';
  assert public.save_fulfilment_sku(sel, 'bad code!', 'x x') = 'code', 'A: code';
  assert public.save_fulfilment_sku(sel, 'MUG', 'Mug') = 'ok', 'A: sku2';
  select id into sku from public.fulfilment_skus where seller_id = sel and code = 'TSHIRT-M';
  select id into sku2 from public.fulfilment_skus where seller_id = sel and code = 'MUG';
  begin perform public.save_fulfilment_sku(sel2, 'X1', 'Not mine'); assert false, 'A: other seller';
  exception when insufficient_privilege then null; end;

  -- B. finance records the advance (T-309); hub staff add bins, assign them, receive counted stock
  perform set_config('request.jwt.claims', json_build_object('sub', fi, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.record_fulfilment_advance(sel, 140000, 'ADV-FF-1') = 'ok', 'B: advance';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert exists (select 1 from public.fulfilment_sellers() x where x.id = sel), 'B: staff see seller names';
  assert public.add_fulfilment_bin(isb, 'a-01', 'BIN') = 'ok', 'B: bin';
  assert public.add_fulfilment_bin(isb, 'A-01', 'BIN') = 'exists', 'B: once';
  assert public.add_fulfilment_bin(isb, 'A-02', 'BIN') = 'ok', 'B: bin2';
  select id into b1 from public.fulfilment_bins where node_id = isb and code = 'A-01';
  select id into b2 from public.fulfilment_bins where node_id = isb and code = 'A-02';
  assert public.receive_fulfilment_stock(b1, sku, 5, 'DN-1') = 'other_seller', 'B: unassigned bin';
  assert public.assign_fulfilment_bin(b1, sel) = 'ok' and public.assign_fulfilment_bin(b2, sel) = 'ok', 'B: assigned';
  assert public.receive_fulfilment_stock(b1, sku, 3, 'DN-1') = 'ok', 'B: received 3';
  assert public.receive_fulfilment_stock(b2, sku, 4, 'DN-1') = 'ok', 'B: received 4';
  assert public.receive_fulfilment_stock(b2, sku2, 2, 'DN-1') = 'ok', 'B: received mugs';
  assert public.receive_fulfilment_stock(b1, sku, 0, 'DN-1') = 'qty', 'B: qty';
  assert public.assign_fulfilment_bin(b1, sel2) = 'not_empty', 'B: cannot move a full bin';
  assert (select sum(qty) from public.fulfilment_stock where sku_id = sku) = 7, 'B: count matches';

  -- C. seller orders; cannot order more than available (open orders reserve stock)
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.create_fulfilment_order(sel, isb, 'ORD-1', 'FLYER_S',
    jsonb_build_array(jsonb_build_object('sku', sku, 'qty', 5), jsonb_build_object('sku', sku2, 'qty', 1))) = 'ok', 'C: order';
  assert public.create_fulfilment_order(sel, isb, 'ORD-2', 'SELLER',
    jsonb_build_array(jsonb_build_object('sku', sku, 'qty', 3))) = 'not_enough_stock', 'C: reserved';
  assert public.create_fulfilment_order(sel, isb, 'ORD-1', 'SELLER',
    jsonb_build_array(jsonb_build_object('sku', sku, 'qty', 1))) = 'duplicate', 'C: duplicate';
  assert public.create_fulfilment_order(sel, isb, 'ORD-3', 'SELLER', '[{"sku":"nope","qty":1}]') = 'lines', 'C: bad lines';
  assert (select count(*) from public.fulfilment_orders where seller_id = sel) = 1, 'C: failed orders leave nothing';
  assert public.create_fulfilment_order(sel, isb, 'ORD-2', 'SELLER',
    jsonb_build_array(jsonb_build_object('sku', sku, 'qty', 2))) = 'ok', 'C: order 2';
  select id into o1 from public.fulfilment_orders where reference = 'ORD-1';
  select id into o2 from public.fulfilment_orders where reference = 'ORD-2';
  assert public.cancel_fulfilment_order(o2) = 'ok', 'C: seller cancels';

  -- other seller sees none of it
  perform set_config('request.jwt.claims', json_build_object('sub', su2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.fulfilment_stock) = 0 and (select count(*) from public.fulfilment_orders) = 0, 'C: isolation';

  -- D. pick takes from the smaller bin first, all or nothing; pack ties to the seller's parcel
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.pack_fulfilment_order(o1, awb1) = 'not_picked', 'D: pick first';
  assert public.pick_fulfilment_order(o1) = 'ok', 'D: picked';
  assert public.pick_fulfilment_order(o1) = 'not_new', 'D: once';
  assert (select qty from public.fulfilment_stock where sku_id = sku and bin_id = b1) = 0
     and (select qty from public.fulfilment_stock where sku_id = sku and bin_id = b2) = 2, 'D: stock left';
  assert (select sum(-qty) from public.fulfilment_moves where order_id = o1) = 6, 'D: moves';
  assert public.pack_fulfilment_order(o1, awb2) = 'awb', 'D: other seller parcel';
  assert public.pack_fulfilment_order(o1, lower(awb1)) = 'ok', 'D: packed';

  -- E. count correction is for the hub manager, with a reason
  begin perform public.adjust_fulfilment_stock(b2, sku, 1, 'Found one damaged'); assert false, 'E: staff blocked';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', mg, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.adjust_fulfilment_stock(b2, sku, 1, 'bad') = 'reason', 'E: reason';
  assert public.adjust_fulfilment_stock(b2, sku, 1, 'Found one damaged in count') = 'ok', 'E: adjusted';
  assert (select qty from public.fulfilment_moves where kind = 'ADJUST' and sku_id = sku) = -1, 'E: move';
  assert public.receive_fulfilment_stock(b1, sku, 1, 'RET-1', true) = 'ok', 'E: return restocked';

  -- F. month counts for the statement
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.fulfilment_month(sel, mon);
  assert jsonb_array_length(r -> 'holds') = 2 and (r ->> 'returns')::int = 1, 'F: holds/returns ' || r::text;
  assert (r -> 'receipts' ->> 0)::int = 9, 'F: one delivery of 9 units ' || r::text;
  assert (r -> 'orders' -> 0 ->> 'items')::int = 6 and r -> 'orders' -> 0 ->> 'packaging' = 'FLYER_S', 'F: orders ' || r::text;
  begin perform public.fulfilment_month(sel2, mon); assert false, 'F: not yours';
  exception when insufficient_privilege then null; end;

  raise exception 'ALL_TESTS_PASSED';
end $$;
