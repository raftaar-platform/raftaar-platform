-- T-571 Dukaan OS bills: server totals match the domain rules, stock moves per line, idempotent,
-- no partial bills, returns by quantity (never over), bill numbers unique per shop, append-only,
-- no cross-shop access. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  shop_a uuid; soap uuid := gen_random_uuid(); rice uuid := gen_random_uuid();
  bill uuid := gen_random_uuid(); l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid();
  e_bill uuid := gen_random_uuid(); ret uuid := gen_random_uuid(); j jsonb; ok boolean;
  bill_ev jsonb;
begin
  insert into auth.users (id, email) values (u_a, 'bill-a@example.test'), (u_b, 'bill-b@example.test');
  insert into public.profiles (id, full_name) values (u_a, 'Ahmed'), (u_b, 'Bilal') on conflict (id) do nothing;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  shop_a := public.create_my_shop('Ahmed Kiryana');
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', soap, 'name_ur', 'صابن', 'unit', 'piece', 'sell_price_minor', 6000)),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'item_upserted', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', rice, 'name_en', 'Rice', 'unit', 'kg', 'sell_price_minor', 33333)),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', soap, 'qty', 10, 'reason', 'opening')),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'stock_moved', 'client_created_at', now(),
      'payload', jsonb_build_object('item_id', rice, 'qty', 20, 'reason', 'opening'))));
  assert (select bool_and(x ->> 'status' = 'APPLIED') from jsonb_array_elements(j) x), 'setup: ' || j::text;

  -- A. a wrong total is refused and writes nothing
  bill_ev := jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
    'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0001', 'payment_mode', 'cash',
      'subtotal_minor', 67000, 'discount_minor', 500, 'total_minor', 66499,
      'lines', jsonb_build_array(
        jsonb_build_object('line_id', gen_random_uuid(), 'item_id', rice, 'qty', 1.5, 'unit_price_minor', 33333, 'discount_minor', 1000),
        jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 3, 'unit_price_minor', 6000))));
  j := public.shop_sync(jsonb_build_array(bill_ev));
  assert j -> 0 ->> 'error' = 'TOTALS_MISMATCH', 'A: mismatch: ' || j::text;
  execute 'reset role';
  assert (select count(*) from public.shop_bills) = 0 and (select count(*) from public.shop_bill_lines) = 0, 'A: nothing written';
  execute 'set local role authenticated';

  -- B. the same bill with the right totals (1.5 kg × 333.33 = 499.995 → Rs 500.00, less Rs 10; 3 × 60)
  bill_ev := jsonb_build_object('client_event_id', e_bill, 'event_type', 'bill_created', 'client_created_at', now(),
    'payload', jsonb_build_object('bill_id', bill, 'bill_no', 'AS9J-0001', 'payment_mode', 'cash',
      'customer_name', 'Ahmed', 'customer_phone', '+923001234567',
      'subtotal_minor', 67000, 'discount_minor', 500, 'total_minor', 66500,
      'lines', jsonb_build_array(
        jsonb_build_object('line_id', l1, 'item_id', rice, 'qty', 1.5, 'unit_price_minor', 33333, 'discount_minor', 1000),
        jsonb_build_object('line_id', l2, 'item_id', soap, 'qty', 3, 'unit_price_minor', 6000))));
  j := public.shop_sync(jsonb_build_array(bill_ev));
  assert j -> 0 ->> 'status' = 'APPLIED', 'B: applied: ' || j::text;
  -- resend: same answer, nothing doubled
  j := public.shop_sync(jsonb_build_array(bill_ev));
  assert j -> 0 ->> 'status' = 'APPLIED', 'B: resend';
  j := public.my_shop();
  assert (select (x ->> 'stock')::numeric from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = soap) = 7, 'B: soap stock 7';
  assert (select (x ->> 'stock')::numeric from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = rice) = 18.5, 'B: rice 18.5';
  j := public.my_shop_bills();
  assert jsonb_array_length(j) = 1, 'B: one bill';
  assert (j -> 0 ->> 'total_minor')::bigint = 66500 and j -> 0 ->> 'bill_no' = 'AS9J-0001', 'B: stored as printed';
  assert (j #>> '{0,lines,0,amount_minor}')::bigint = 49000, 'B: line amount';
  assert j #>> '{0,lines,1,name}' = 'صابن', 'B: name snapshot';

  -- C. bad bills: number used, other rules
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0001', 'subtotal_minor', 6000, 'total_minor', 6000,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1, 'unit_price_minor', 6000)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0002', 'subtotal_minor', 0, 'total_minor', 0,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1.5, 'unit_price_minor', 0)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0003', 'subtotal_minor', 0, 'total_minor', 0,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1, 'unit_price_minor', 100, 'discount_minor', 101)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0004', 'payment_mode', 'udhaar', 'subtotal_minor', 100, 'total_minor', 100,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1, 'unit_price_minor', 100)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'bad', 'subtotal_minor', 100, 'total_minor', 100,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1, 'unit_price_minor', 100))))));
  assert j -> 0 ->> 'error' = 'BILL_NO_USED', 'C: number used: ' || j::text;
  assert j -> 1 ->> 'error' = 'BAD_QTY', 'C: no part pieces';
  assert j -> 2 ->> 'error' = 'BAD_DISCOUNT', 'C: discount over line';
  assert j -> 3 ->> 'error' = 'BAD_PAYMENT', 'C: udhaar later';
  assert j -> 4 ->> 'error' = 'BAD_BILL_NO', 'C: bill number format';

  -- D. returns by quantity: 1 soap now (Rs 60 less 500×18000/67000 share), then 2 more, never a 4th
  -- line 2 amount 18000; F(1) = 6000 − round(6000×500/67000)=45 → 5955
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_returned', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', ret, 'bill_no', 'AS9J-0005', 'original_bill_id', bill, 'total_minor', 5955,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'original_line_id', l2, 'qty', 1, 'amount_minor', 5955))))));
  assert j -> 0 ->> 'status' = 'APPLIED', 'D: return applied: ' || j::text;
  -- F(3) = 18000 − round(18000×500/67000)=134 → 17866; F(3) − F(1) = 11911
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_returned', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0006', 'original_bill_id', bill, 'total_minor', 11911,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'original_line_id', l2, 'qty', 2, 'amount_minor', 11911)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_returned', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0007', 'original_bill_id', bill, 'total_minor', 0,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'original_line_id', l2, 'qty', 1, 'amount_minor', 0)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_returned', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'AS9J-0008', 'original_bill_id', ret, 'total_minor', 0,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'original_line_id', l2, 'qty', 1, 'amount_minor', 0))))));
  assert j -> 0 ->> 'status' = 'APPLIED', 'D: second return: ' || j::text;
  assert j -> 1 ->> 'error' = 'OVER_RETURN', 'D: not more than sold';
  assert j -> 2 ->> 'error' = 'NO_BILL', 'D: cannot return a return';
  j := public.my_shop();
  assert (select (x ->> 'stock')::numeric from jsonb_array_elements(j -> 'items') x where (x ->> 'id')::uuid = soap) = 10, 'D: stock back to 10';
  execute 'reset role';
  assert (select sum(total_minor) from public.shop_bills where original_bill_id = bill) = 17866, 'D: refunds = line less its discount share';
  assert (select count(*) from public.shop_stock_moves where reason = 'sale_return') = 2, 'D: return moves';

  -- E. append-only bills and lines
  ok := false;
  begin
    update public.shop_bills set total_minor = 1 where id = bill;
  exception when others then
    ok := sqlerrm = 'APPEND_ONLY';
  end;
  assert ok, 'E: bills append-only';
  ok := false;
  begin
    delete from public.shop_bill_lines where id = l1;
  exception when others then
    ok := sqlerrm = 'APPEND_ONLY';
  end;
  assert ok, 'E: lines append-only';

  -- F. another shop sees no bills and cannot return them or bill this shop's items
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.create_my_shop('Bilal Store');
  assert jsonb_array_length(public.my_shop_bills()) = 0, 'F: no bills seen';
  j := public.shop_sync(jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_returned', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'BB22-0001', 'original_bill_id', bill, 'total_minor', 0,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'original_line_id', l1, 'qty', 0.5, 'amount_minor', 0)))),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'bill_created', 'client_created_at', now(),
      'payload', jsonb_build_object('bill_id', gen_random_uuid(), 'bill_no', 'BB22-0002', 'subtotal_minor', 6000, 'total_minor', 6000,
        'lines', jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'item_id', soap, 'qty', 1, 'unit_price_minor', 6000))))));
  assert j -> 0 ->> 'error' = 'NO_BILL', 'F: no cross-shop return: ' || j::text;
  assert j -> 1 ->> 'error' = 'NOT_YOUR_ITEM', 'F: no cross-shop items';
  ok := false;
  begin
    perform count(*) from public.shop_bills;
  exception when insufficient_privilege then
    ok := true;
  end;
  assert ok, 'F: no direct reads';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
