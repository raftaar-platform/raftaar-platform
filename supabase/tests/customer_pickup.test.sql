-- T-122 (ADR 0014): an ordinary customer (no seller account, email-code sign-in only) books a
-- home pickup. Real-user checks: double tap, a stranger reusing the key, spam, bad inputs.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid(); cu2 uuid := gen_random_uuid();
  isb uuid; khi uuid; rs uuid; r jsonb; x jsonb; failed boolean; d date := (private.pk_now())::date + 1;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into khi from public.cities where name = 'Multan';
  insert into auth.users (id, email) select u, 'cp' || i || '@example.test' from unnest(array[a1, a2, cu, cu2]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Cust ' || i from unnest(array[a1, a2, cu, cu2]) with ordinality t(u, i) on conflict (id) do nothing;
  update public.profiles set email = 'ahmed@example.test' where id = cu;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 922, 'Customer pickup test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- A. not signed in: refused
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin
    perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
      'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', khi, 800, d, 'morning', 'cust-key-0001');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: anon refused';

  -- B. signed-in customer, no seller account: booked at walk-in price, no COD, not paid yet
  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', khi, 800, d, 'morning', 'cust-key-0001');
  assert (r ->> 'repeat')::boolean = false and (r ->> 'total_minor')::bigint >= 35000, 'B: walk-in inter-city price ' || r::text;
  assert r ->> 'ref' like 'RXP-%', 'B: pickup ref';
  execute 'reset role';
  assert (select booked_via::text = 'customer_web' and cod_amount_minor = 0 and not prepaid_at_counter and state::text = 'BOOKED'
          from public.parcels where awb = r ->> 'awb'), 'B: parcel shape';
  assert exists (select 1 from public.notifications where template = 'customer_pickup_booked' and recipient_email = 'ahmed@example.test'), 'B: email queued';
  execute 'set local role authenticated';

  -- C. double tap / retry: same booking back, nothing new
  x := public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', khi, 800, d, 'morning', 'cust-key-0001');
  assert x ->> 'awb' = r ->> 'awb' and (x ->> 'repeat')::boolean and x ->> 'ref' = r ->> 'ref', 'C: same booking';
  assert jsonb_array_length(public.my_customer_bookings()) = 1, 'C: one booking';

  -- D. a stranger cannot read someone else's booking by guessing the key
  perform set_config('request.jwt.claims', json_build_object('sub', cu2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin
    perform public.customer_book_pickup('Bilal', '+923001234568', 'House 9, Street 2, G-9, Islamabad', isb,
      'Ali', '+923111234568', 'Flat 8, Cantt Road', khi, 500, d, 'evening', 'cust-key-0001');
  exception when check_violation then failed := true; end;
  assert failed, 'D: key belongs to someone else';
  assert jsonb_array_length(public.my_customer_bookings()) = 0, 'D: stranger sees nothing';

  -- E. spam: a 4th open booking is refused
  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d, 'afternoon', 'cust-key-0002');
  perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d, 'evening', 'cust-key-0003');
  failed := false;
  begin
    perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
      'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d, 'evening', 'cust-key-0004');
  exception when check_violation then failed := sqlerrm = 'TOO_MANY_OPEN_BOOKINGS'; end;
  assert failed, 'E: fourth open booking refused';
  assert jsonb_array_length(public.my_customer_bookings()) = 3, 'E: my bookings shows 3';

  -- F. bad inputs: past date, too far, short address, bad phone, too heavy
  failed := false;
  begin perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d - 3, 'morning', 'cust-key-0101');
  exception when check_violation then failed := sqlerrm = 'BAD_DATE'; end;
  assert failed, 'F: past date';
  failed := false;
  begin perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d + 10, 'morning', 'cust-key-0102');
  exception when check_violation then failed := sqlerrm = 'BAD_DATE'; end;
  assert failed, 'F: too far ahead';
  failed := false;
  begin perform public.customer_book_pickup('Ahmed', '+923001234567', 'F-7', isb, 'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d, 'morning', 'cust-key-0103');
  exception when check_violation then failed := sqlerrm = 'PICKUP_ADDRESS_REQUIRED'; end;
  assert failed, 'F: short address';
  failed := false;
  begin perform public.customer_book_pickup('Ahmed', '03001234567', 'House 1, Street 7, F-7', isb, 'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 400, d, 'morning', 'cust-key-0104');
  exception when check_violation then failed := sqlerrm = 'SENDER_REQUIRED'; end;
  assert failed, 'F: phone not in +92 form';
  failed := false;
  begin perform public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 'Sana', '+923111234567', 'House 22, Street 4, F-8', isb, 40000, d, 'morning', 'cust-key-0105');
  exception when check_violation then failed := sqlerrm = 'WEIGHT_OUT_OF_RANGE'; end;
  assert failed, 'F: too heavy';

  raise exception 'ALL_TESTS_PASSED';
end $$;
