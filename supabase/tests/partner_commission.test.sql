-- T-143 step 2: commission accrues for partner nodes only, once per parcel, double-entry balanced.
-- Partner outlet books a walk-in (12% of fee before tax); partner hub receives a parcel (Rs 15);
-- the company hub earns nothing; repeat scans and double taps add nothing.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); shop uuid := gen_random_uuid(); hubp uuid := gen_random_uuid();
  cust uuid := gen_random_uuid(); isb uuid; mux uuid; isb_node uuid; rs uuid; app uuid; out_node uuid; hub_node uuid;
  b jsonb; awb text; e jsonb; d date := (private.pk_now())::date + 1;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into mux from public.cities where name = 'Multan';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'pc' || i || '@example.test' from unnest(array[a1, a2, shop, hubp, cust]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'PC ' || i from unnest(array[a1, a2, shop, hubp, cust]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  assert (select value from public.partner_rates where country_code = 'PK' and kind = 'outlet_booking_bps') = 1200
     and (select value from public.partner_rates where country_code = 'PK' and kind = 'hub_handling') = 1500, 'rates match ADR 0015';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 926, 'Commission test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- partner outlet + partner hub through the real application flow
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234500', isb, 'Shop 4, Main Road, G-9 Markaz', '1234');
  perform set_config('request.jwt.claims', json_build_object('sub', hubp, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_partner('hub', 'Sana Logistics', 'Sana', '+923111234500', isb, 'Plot 7, Industrial Area I-9', '5678', 2000, 6);
  execute 'reset role';
  select id into app from public.partner_applications where applicant_id = shop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_partner_application(app, true, 'ISB-OUT-77');
  execute 'reset role';
  select id into app from public.partner_applications where applicant_id = hubp;
  execute 'set local role authenticated';
  perform public.review_partner_application(app, true, 'ISB-HUB-77');
  execute 'reset role';
  select id into out_node from public.nodes where code = 'ISB-OUT-77';
  select id into hub_node from public.nodes where code = 'ISB-HUB-77';
  execute 'set local role authenticated';

  -- A. walk-in booked at the partner outlet: Rs 350 fee, no tax -> Rs 42 commission; double tap adds nothing
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  b := public.counter_book(out_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', mux, 800, 0, 'cash', 'comm-key-0001');
  perform public.counter_book(out_node, 'Bilal', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Gulgasht Colony', mux, 800, 0, 'cash', 'comm-key-0001');
  e := public.partner_earnings(out_node);
  assert (e -> 'by_kind' -> 'outlet_booking' ->> 'amount_minor')::bigint = 4200
     and (e -> 'by_kind' -> 'outlet_booking' ->> 'parcels')::int = 1, 'A: Rs 42 once ' || e::text;
  assert (e ->> 'payable_minor')::bigint = 4200, 'A: payable Rs 42';

  -- B. partner hub receives a paid home-pickup parcel: Rs 15; a second scan adds nothing
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  awb := public.customer_book_pickup('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 'Sana', '+923111234567',
    'Flat 3, Gulgasht Colony', mux, 500, d, 'morning', 'comm-key-0002') ->> 'awb';
  perform set_config('request.jwt.claims', json_build_object('sub', hubp, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.collect_customer_fee(hub_node, awb, 'cash');
  perform public.hub_receive(hub_node, array[awb]);
  perform public.hub_receive(hub_node, array[awb]);
  e := public.partner_earnings(hub_node);
  assert (e -> 'by_kind' -> 'hub_handling' ->> 'amount_minor')::bigint = 1500, 'B: Rs 15 once ' || e::text;
  assert e -> 'by_kind' -> 'outlet_booking' is null, 'B: a hub fee payment is not outlet commission';

  -- C. the company hub earns nothing; others cannot read a partner's earnings
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    perform public.partner_earnings(hub_node);
    assert false, 'C: outlet partner must not read the hub partner';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  assert not exists (select 1 from public.partner_commissions where node_id = isb_node), 'C: company hub earns nothing';
  assert not exists (select 1 from public.ledger_entries x join public.journals j on j.id = x.journal_id
    where j.kind = 'partner_commission' group by x.journal_id having sum(x.amount_minor) <> 0), 'C: balanced';

  raise exception 'ALL_TESTS_PASSED';
end $$;
