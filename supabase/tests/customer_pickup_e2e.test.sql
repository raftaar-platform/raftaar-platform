-- T-122 end to end, three customers in a row (cash intercity, cash same city, Easypaisa):
-- book -> double tap -> hub refuses unpaid -> counter takes fee -> double tap -> receipt -> hub
-- receives -> customer sees "paid". Always rolls back; success = ERROR: ALL_TESTS_PASSED (3 runs).
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); hub uuid := gen_random_uuid(); agent uuid := gen_random_uuid();
  cu uuid; isb uuid; mux uuid; isb_node uuid; rs uuid; b jsonb; b2 jsonb; f jsonb; f2 jsonb; h jsonb; i int; d date := (private.pk_now())::date + 1;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into mux from public.cities where name = 'Multan';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'e2e' || k || '@example.test' from unnest(array[a1, a2, hub, agent]) with ordinality t(u, k);
  insert into public.profiles (id, full_name) select u, 'E2E ' || k from unnest(array[a1, a2, hub, agent]) with ordinality t(u, k) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub, 'hub_staff', isb_node), (agent, 'counter_agent', isb_node);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 925, 'E2E', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  for i in 1..3 loop
    cu := gen_random_uuid();
    execute 'reset role';
    insert into auth.users (id, email) values (cu, 'buyer' || i || '@example.test');
    insert into public.profiles (id, full_name, email) values (cu, 'Buyer ' || i, 'buyer' || i || '@example.test')
      on conflict (id) do update set email = excluded.email;
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    b := public.customer_book_pickup('Ahmed', '+923001234567', 'House ' || i || ', Street 7, F-7', isb,
      'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', case when i = 2 then isb else mux end, 500 * i, d, 'morning', 'e2e-key-000' || i);
    b2 := public.customer_book_pickup('Ahmed', '+923001234567', 'House ' || i || ', Street 7, F-7', isb,
      'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', case when i = 2 then isb else mux end, 500 * i, d, 'morning', 'e2e-key-000' || i);
    assert b ->> 'awb' = b2 ->> 'awb' and (b2 ->> 'repeat')::boolean, 'run ' || i || ': double tap';
    assert jsonb_array_length(public.my_customer_bookings()) = 1, 'run ' || i || ': my bookings';

    perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    h := public.hub_receive(isb_node, array[b ->> 'awb']);
    assert h -> 0 ->> 'error' = 'FEE_NOT_PAID', 'run ' || i || ': unpaid blocked';

    perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    f := public.collect_customer_fee(isb_node, b ->> 'awb', case when i = 3 then 'wallet' else 'cash' end,
      case when i = 3 then 'easypaisa' end, case when i = 3 then 'EP-E2E-0003' end);
    f2 := public.collect_customer_fee(isb_node, b ->> 'awb', 'cash');
    assert f ->> 'receipt_no' = f2 ->> 'receipt_no' and (f2 ->> 'repeat')::boolean, 'run ' || i || ': fee once';
    assert (f ->> 'total_minor')::bigint = (b ->> 'total_minor')::bigint, 'run ' || i || ': fee equals quote';
    assert jsonb_typeof(public.counter_receipt(b ->> 'awb')) = 'object', 'run ' || i || ': receipt prints';

    perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    h := public.hub_receive(isb_node, array[b ->> 'awb']);
    assert (h -> 0 ->> 'ok')::boolean and h -> 0 ->> 'to' = 'IN_HUB', 'run ' || i || ': received ' || h::text;
    perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    assert (public.my_customer_bookings() -> 0 ->> 'paid')::boolean, 'run ' || i || ': customer sees paid';
  end loop;
  raise exception 'ALL_TESTS_PASSED (3 runs)';
end $$;
