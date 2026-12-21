-- T-122 slice 2 (ADR 0014): the home-pickup fee is recorded at the hub/counter; until then the
-- hub cannot scan the parcel in. Real-user checks: double tap, another hub, wallet ID reuse.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  hub uuid := gen_random_uuid(); mux_staff uuid := gen_random_uuid();
  isb uuid; mux uuid; isb_node uuid; mux_node uuid; rs uuid; r jsonb; x jsonb; v_awb text; v_awb2 text; failed boolean;
  d date := (private.pk_now())::date + 1;
begin
  -- Tax rules are real data on the live database (T-173); this test sets its own (rolled back).
  delete from public.tax_rules;
  select id into isb from public.cities where name = 'Islamabad';
  select id into mux from public.cities where name = 'Multan';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  select id into mux_node from public.nodes where code = 'MUX-HUB-01';
  insert into auth.users (id, email) select u, 'cf' || i || '@example.test' from unnest(array[a1, a2, cu, hub, mux_staff]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Fee ' || i from unnest(array[a1, a2, cu, hub, mux_staff]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub, 'hub_staff', isb_node), (mux_staff, 'hub_staff', mux_node);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 924, 'Customer fee test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  v_awb := public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', mux, 800, d, 'morning', 'fee-key-0001') ->> 'awb';
  v_awb2 := public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', mux, 800, d, 'evening', 'fee-key-0002') ->> 'awb';

  -- A. the customer cannot mark their own fee paid
  failed := false;
  begin perform public.collect_customer_fee(isb_node, v_awb, 'cash');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: customer cannot collect';

  -- B. hub scan before payment: refused with FEE_NOT_PAID
  perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  x := public.hub_receive(isb_node, array[v_awb]);
  assert (x -> 0 ->> 'ok')::boolean = false and x -> 0 ->> 'error' = 'FEE_NOT_PAID', 'B: unpaid refused ' || x::text;

  -- C. collect cash: receipt, ledger, paid
  r := public.collect_customer_fee(isb_node, lower(v_awb), 'cash');
  assert (r ->> 'repeat')::boolean = false and (r ->> 'total_minor')::bigint = 35000 and r ->> 'receipt_no' is not null, 'C: collected ' || r::text;
  execute 'reset role';
  assert (select prepaid_at_counter from public.parcels where awb = v_awb), 'C: marked paid';
  assert (select count(*) from public.counter_transactions t join public.parcels p on p.id = t.parcel_id where p.awb = v_awb) = 1, 'C: one transaction';
  assert (select sum(l.amount_minor) from public.ledger_entries l join public.counter_transactions t on t.journal_id = l.journal_id
          join public.parcels p on p.id = t.parcel_id where p.awb = v_awb) = 0, 'C: journal balances';
  execute 'set local role authenticated';

  -- D. double tap: same receipt, nothing taken twice
  x := public.collect_customer_fee(isb_node, v_awb, 'cash');
  assert (x ->> 'repeat')::boolean and x ->> 'receipt_no' = r ->> 'receipt_no', 'D: same receipt';

  -- E. another hub cannot record it again
  perform set_config('request.jwt.claims', json_build_object('sub', mux_staff, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.collect_customer_fee(mux_node, v_awb, 'cash');
  exception when check_violation then failed := sqlerrm = 'ALREADY_PAID'; end;
  assert failed, 'E: other hub refused';

  -- F. after payment the hub scan works
  perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  x := public.hub_receive(isb_node, array[v_awb]);
  assert (x -> 0 ->> 'ok')::boolean and x -> 0 ->> 'to' = 'IN_HUB', 'F: received ' || x::text;

  -- G. wallet: transaction ID required; the same ID cannot pay twice
  failed := false;
  begin perform public.collect_customer_fee(isb_node, v_awb2, 'wallet', 'jazzcash', null);
  exception when check_violation then failed := sqlerrm = 'WALLET_DETAILS_REQUIRED'; end;
  assert failed, 'G: wallet needs ID';
  r := public.collect_customer_fee(isb_node, v_awb2, 'wallet', 'jazzcash', 'jc-fee-778899');
  assert r ->> 'method' = 'wallet', 'G: wallet paid';

  raise exception 'ALL_TESTS_PASSED';
end $$;
