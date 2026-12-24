-- T-562: marketplace COD checkout. A buyer (no sign-in) prices a cart and places an order; the
-- parcel is booked with the existing rules, a fulfilment order holds the stock at the hub, and
-- limits stop abuse. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); own uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  isb uuid; city uuid; rs uuid; sel uuid; sel2 uuid; bin uuid; bin2 uuid;
  sku uuid; sku_big uuid; sku2 uuid; sku_rev uuid; cat uuid;
  l1 uuid; l_big uuid; l_other uuid; l_rev uuid;
  r jsonb; q jsonb; p public.parcels%rowtype; fo public.fulfilment_orders%rowtype; n int; failed boolean;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  update public.nodes set active = true where id = isb;  -- fresh databases start with sites closed
  update public.cities set active = true where id = city;
  insert into auth.users (id, email) select u, 'mkc' || i || '@example.test'
    from unnest(array[a1, a2, own, other_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Checkout Person ' || i
    from unnest(array[a1, a2, own, other_u]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');

  -- A tier-C (Rs 10,000 COD limit) approved seller with stock at the hub, and a second shop.
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
    values ('Ahmed Store', 'active', 'approved', 'C', city) returning id into sel;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
    values ('Bilal Store', 'active', 'approved', 'C', city) returning id into sel2;
  insert into public.role_assignments (profile_id, role, seller_id) values (own, 'seller_owner', sel), (other_u, 'seller_owner', sel2);
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'TSHIRT-M', 'Cotton T-shirt M') returning id into sku;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'WATCH', 'Watch') returning id into sku_big;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'MUG', 'Mug') returning id into sku_rev;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel2, 'CAP', 'Cap') returning id into sku2;
  insert into public.fulfilment_bins (node_id, code, seller_id) values (isb, 'MKC-01', sel) returning id into bin;
  insert into public.fulfilment_bins (node_id, code, seller_id) values (isb, 'MKC-02', sel2) returning id into bin2;
  insert into public.fulfilment_stock (sku_id, bin_id, qty) values (sku, bin, 5), (sku_big, bin, 5), (sku_rev, bin, 5), (sku2, bin2, 5);
  select id into cat from public.market_categories where slug = 'clothing';
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status, reviewed_at)
    values (sel, sku, isb, cat, 'Cotton T-shirt', 99900, 'live', now()) returning id into l1;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status, reviewed_at)
    values (sel, sku_big, isb, cat, 'Gold watch', 900000, 'live', now()) returning id into l_big;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status)
    values (sel, sku_rev, isb, cat, 'Steel mug', 50000, 'review') returning id into l_rev;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status, reviewed_at)
    values (sel2, sku2, isb, cat, 'Sun cap', 30000, 'live', now()) returning id into l_other;

  -- Our own rate card (fresh databases have none): made by one admin, switched on by another.
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
    values ('PK', 962, 'Marketplace checkout test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);
  execute 'reset role';

  execute 'set local role anon';
  perform set_config('request.jwt.claims', '', true);
  -- A. quote: 2 shirts, 1 kg, same city → items + account delivery fee
  q := public.market_quote(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 2)), city);
  assert (q ->> 'ok')::boolean, 'A: quote ok ' || q::text;
  assert (q ->> 'items_minor')::bigint = 199800 and (q ->> 'delivery_fee_minor')::bigint = 15000
     and (q ->> 'cod_minor')::bigint = 214800 and (q ->> 'same_city')::boolean, 'A: totals ' || q::text;
  assert public.market_quote(jsonb_build_array(jsonb_build_object('listing', l_rev, 'qty', 1)), city) ->> 'error' = 'NOT_AVAILABLE', 'A: review listing';
  assert public.market_quote(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 1), jsonb_build_object('listing', l_other, 'qty', 1)), city) ->> 'error' = 'ONE_SHOP', 'A: one shop per order';
  assert public.market_quote(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 0)), city) ->> 'error' = 'LINES', 'A: qty';
  assert public.market_quote('[]'::jsonb, city) ->> 'error' = 'LINES', 'A: empty cart';

  -- B. place an order: parcel booked by the existing rules, fulfilment order holds the stock
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.1"}', true);
  r := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 2)),
         'Ahmed Buyer', '0300 1234567', 'House 5, Street 2, G-9', city, 'test-key-0001');
  assert (r ->> 'ok')::boolean and r ->> 'ref' like 'RXM-%', 'B: order placed ' || r::text;
  assert (r ->> 'cod_minor')::bigint = 214800, 'B: COD = items + fee';
  execute 'reset role';
  select * into p from public.parcels where awb = r ->> 'awb';
  assert p.seller_id = sel and p.booked_via = 'marketplace' and p.cod_amount_minor = 214800
     and p.receiver_phone = '+923001234567' and p.weight_grams = 1000, 'B: parcel ' || row_to_json(p)::text;
  select * into fo from public.fulfilment_orders where seller_id = sel and reference = r ->> 'awb';
  assert fo.status = 'NEW' and fo.node_id = isb, 'B: fulfilment order with AWB as reference';
  assert (select qty from public.fulfilment_order_lines where order_id = fo.id and sku_id = sku) = 2, 'B: line';
  assert private.fulfilment_reserved(sku) = 2, 'B: 2 units held';
  execute 'set local role anon';

  -- C. retry with the same key returns the same order, no second parcel
  q := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 2)),
         'Ahmed Buyer', '0300 1234567', 'House 5, Street 2, G-9', city, 'test-key-0001');
  assert (q ->> 'repeat')::boolean and q ->> 'ref' = r ->> 'ref', 'C: idempotent';
  execute 'reset role';
  select count(*) into n from public.parcels where seller_id = sel;
  assert n = 1, 'C: one parcel';
  execute 'set local role anon';

  -- D. stock: 5 on hand, 2 held → 4 more refused, 3 more fine
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.2"}', true);
  q := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 4)),
         'Sara Buyer', '03001234568', 'House 7, Street 9, F-8', city, 'test-key-0002');
  assert q ->> 'error' = 'NOT_ENOUGH_STOCK', 'D: oversell refused ' || q::text;
  q := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 3)),
         'Sara Buyer', '03001234568', 'House 7, Street 9, F-8', city, 'test-key-0003');
  assert (q ->> 'ok')::boolean, 'D: rest of stock ' || q::text;

  -- E. input and COD limit (Rs 10,000 for tier C): nothing is booked when refused
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.3"}', true);
  assert public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l_big, 'qty', 1)),
         'Ali Buyer', '12345', 'House 1, Street 1, I-8', city, 'test-key-0004') ->> 'error' = 'PHONE', 'E: phone';
  assert public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l_big, 'qty', 1)),
         'Ali Buyer', '03001234569', 'short', city, 'test-key-0005') ->> 'error' = 'ADDRESS', 'E: address';
  q := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l_big, 'qty', 2)),
         'Ali Buyer', '03001234569', 'House 1, Street 1, I-8', city, 'test-key-0006');
  assert q ->> 'error' = 'COD_OVER_LIMIT', 'E: COD limit ' || q::text;
  assert public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l1, 'qty', 1)),
         'Ali Buyer', '03001234569', 'House 1, Street 1, I-8', city, 'bad key') ->> 'error' = 'KEY', 'E: key';
  execute 'reset role';
  select count(*) into n from public.parcels where seller_id = sel;
  assert n = 2, 'E: refused orders booked nothing';
  execute 'set local role anon';

  -- F. per-phone limit: a burst from one phone is stopped
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.4"}', true);
  for i in 1..4 loop
    q := public.market_place_order(jsonb_build_array(jsonb_build_object('listing', l_other, 'qty', 1)),
           'Zara Buyer', '03001234570', 'House 3, Street 4, F-7', city, 'test-key-01' || i || '0');
  end loop;
  assert q ->> 'error' = 'RATE_LIMITED', 'F: phone burst limited ' || q::text;

  -- G. privacy: anon cannot read orders; a seller reads only their own
  begin perform 1 from public.market_orders limit 1; assert false, 'G: anon table read';
  exception when insufficient_privilege then null; end;
  failed := false;
  begin perform public.my_market_orders(sel); exception when insufficient_privilege then failed := true; end;
  assert failed, 'G: anon cannot list orders';
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role', 'authenticated')::text, true);
  r := public.my_market_orders(sel);
  assert jsonb_array_length(r) = 2 and r -> 0 -> 'lines' -> 0 ->> 'title' = 'Cotton T-shirt', 'G: own orders ' || r::text;
  assert not (r -> 0 ? 'buyer_phone') and not (r -> 0 ? 'buyer_address'), 'G: list has no buyer contact';
  assert (select count(*) from public.market_orders) = 2, 'G: seller reads own rows only';
  failed := false;
  begin perform public.my_market_orders(sel2); exception when insufficient_privilege then failed := true; end;
  assert failed, 'G: not another seller';
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.market_orders) = 3, 'G: other seller sees their own (cap orders)';
  raise exception 'ALL_TESTS_PASSED';
end $$;
