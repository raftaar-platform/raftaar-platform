-- T-570 Dukaan OS core: one shop per owner, items, append-only stock moves, idempotent sync,
-- cost price for the owner only, no cross-shop access. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid();
  sid uuid; city uuid; shop_a uuid; shop_b uuid;
  item uuid := gen_random_uuid(); var uuid := gen_random_uuid(); oil uuid := gen_random_uuid();
  e_open uuid := gen_random_uuid(); e_sale uuid := gen_random_uuid(); j jsonb; n int; ok boolean;
begin
  select city_id into city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_a, 'dk-a@example.test'), (u_b, 'dk-b@example.test'), (u_c, 'dk-c@example.test');
  insert into public.profiles (id, full_name) values (u_a, 'Ahmed'), (u_b, 'Bilal'), (u_c, 'Staff One') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Ahmed Store', 'active', 'approved', city, '+923004470001', 'Shop 1, Street 2, G-9') returning id into sid;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_a, 'seller_owner', sid);

  execute 'set local role authenticated';

  -- A. open a shop, linked to the caller's own seller account; only once
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin
    perform public.create_my_shop('Bilal Store', null, null, sid);
    raise exception 'A: linked someone else''s seller';
  exception when others then
    assert sqlerrm = 'NOT_SELLER_OWNER', 'A: refused other seller: ' || sqlerrm;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  assert public.my_shop() is null, 'A: no shop yet';
  shop_a := public.create_my_shop('  Ahmed Kiryana  ', 'Rahim Yar Khan', '+923001112233', sid);
  begin
    perform public.create_my_shop('Again');
    raise exception 'A: second shop';
  exception when others then
    assert sqlerrm = 'SHOP_EXISTS', 'A: one shop: ' || sqlerrm;
  end;
  assert public.my_shop() #>> '{shop,name}' = 'Ahmed Kiryana', 'A: trimmed name';
  assert (public.my_shop() #>> '{shop,seller_linked}')::boolean, 'A: seller linked';

  -- B. items and moves through sync; repeats are idempotent; bad moves rejected
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'name_ur', 'صابن', 'name_en', 'Soap', 'unit', 'piece',
        'pieces_per_carton', 24, 'buy_price_minor', 5000, 'sell_price_minor', 6000, 'low_stock_level', 10,
        'variants', jsonb_build_array(jsonb_build_object('id', var, 'label', 'Large', 'sell_price_minor', 8000)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', oil, 'name_en', 'Cooking oil', 'unit', 'litre')),
    jsonb_build_object('client_event_id', e_open, 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', 48, 'reason', 'opening')),
    jsonb_build_object('client_event_id', e_sale, 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'variant_id', var, 'qty', -5, 'reason', 'sale')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', 3, 'reason', 'sale')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', 1.5, 'reason', 'purchase')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', oil, 'qty', 2.5, 'reason', 'purchase')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object())));
  assert jsonb_array_length(j) = 8, 'B: one outcome per event';
  assert (select count(*) from jsonb_array_elements(j) x where x ->> 'status' = 'APPLIED') = 5, 'B: 5 applied: ' || j::text;
  assert j -> 4 ->> 'error' = 'INVALID', 'B: a sale cannot add stock';
  assert j -> 5 ->> 'error' = 'BAD_QTY', 'B: no part pieces';
  assert j -> 7 ->> 'error' = 'BAD_LINES', 'B: an empty bill is refused (bills: T-571)';
  -- resend the same two moves: same answers, nothing doubled
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', e_open, 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', 48, 'reason', 'opening')),
    jsonb_build_object('client_event_id', e_sale, 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'variant_id', var, 'qty', -5, 'reason', 'sale'))));
  assert (select bool_and(x ->> 'status' = 'APPLIED') from jsonb_array_elements(j) x), 'B: resend answered';
  j := public.my_shop();
  select x into j from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = item;
  assert (j ->> 'stock')::numeric = 43, 'B: stock = sum of moves, not doubled: ' || (j ->> 'stock');
  assert (j #>> '{variants,0,stock}')::numeric = -5, 'B: variant stock';
  assert (j ->> 'buy_price_minor')::bigint = 5000, 'B: owner sees cost';
  j := public.my_shop();
  select x into j from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = oil;
  assert (j ->> 'stock')::numeric = 2.5, 'B: litres';

  -- C. staff sees no cost price and cannot change it
  execute 'reset role';
  insert into public.shop_members (shop_id, profile_id, role) values (shop_a, u_c, 'staff');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  j := public.my_shop();
  assert j #>> '{shop,role}' = 'staff', 'C: staff';
  select x into j from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = item;
  assert j -> 'buy_price_minor' = 'null'::jsonb, 'C: cost hidden';
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'name_ur', 'صابن', 'unit', 'piece', 'pieces_per_carton', 24,
        'buy_price_minor', 1, 'sell_price_minor', 6500))));
  assert j -> 0 ->> 'status' = 'APPLIED', 'C: staff edits price';
  execute 'reset role';
  assert (select buy_price_minor = 5000 and sell_price_minor = 6500 from public.shop_items where id = item), 'C: cost kept';
  assert (select count(*) from public.shop_item_history where item_id = item) = 1, 'C: old values kept';

  -- D. another shop cannot touch this shop's items or reuse its event ids
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  shop_b := public.create_my_shop('Bilal Store');
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', -1, 'reason', 'sale')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'name_en', 'Taken', 'unit', 'piece')),
    jsonb_build_object('client_event_id', e_open, 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', item, 'qty', 1, 'reason', 'opening'))));
  assert j -> 0 ->> 'error' = 'NOT_YOUR_ITEM', 'D: move refused';
  assert j -> 1 ->> 'error' = 'NOT_YOUR_ITEM', 'D: edit refused';
  assert j -> 2 ->> 'error' = 'DUPLICATE_ID', 'D: event id reuse refused';
  assert jsonb_array_length(public.my_shop() -> 'items') = 0, 'D: own shop is empty';
  ok := false;
  begin
    select count(*) into n from public.shop_items;
  exception when insufficient_privilege then
    ok := true;
  end;
  assert ok, 'D: no direct table reads';

  -- E. moves are append-only; signed-out callers are refused
  execute 'reset role';
  ok := false;
  begin
    update public.shop_stock_moves set qty = 100 where id = e_open;
  exception when others then
    ok := sqlerrm = 'APPEND_ONLY';
  end;
  assert ok, 'E: append-only';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  ok := false;
  begin
    perform public.shop_sync('[]'::jsonb);
  exception when insufficient_privilege then
    ok := true;
  end;
  assert ok, 'E: anon refused';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
