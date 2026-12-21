-- T-025 pricing and tax tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_adm1 uuid := gen_random_uuid(); u_adm2 uuid := gen_random_uuid();
  u_fin uuid := gen_random_uuid(); u_sel uuid := gen_random_uuid();
  s_a uuid; isb uuid; isb_city uuid; rwp_city uuid; v1 uuid; v2 uuid; empty_set uuid; p1 uuid;
  q jsonb; n int; failed boolean; st public.rule_set_status;
begin
  -- Tax rules are real data on the live database (T-173); this test sets its own (rolled back).
  delete from public.tax_rules;
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  select id into rwp_city from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'pt' || i || '@example.test' from unnest(array[u_adm1, u_adm2, u_fin, u_sel]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Pricing Person ' || i from unnest(array[u_adm1, u_adm2, u_fin, u_sel]) with ordinality t(u, i);
  -- Shop A starts pending, so its owner pays walk-in prices until it is approved (T-095).
  insert into public.sellers (business_name, status) values ('Shop A', 'pending') returning id into s_a;
  insert into public.role_assignments (profile_id, role) values (u_adm1, 'admin'), (u_adm2, 'admin'), (u_fin, 'finance');
  insert into public.role_assignments (profile_id, role, seller_id) values (u_sel, 'seller_owner', s_a);

  execute 'set local role authenticated';

  -- 1. admin 1 drafts v1 with a general slab table and one route-specific rate
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 101, 'Pilot rates', u_adm1) returning id into v1;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, insurance_bps)
  values (v1, 'intra_city', 0, 500, 20000, 0, 100, 3000, 50),
         (v1, 'intra_city', 500, 1000, 25000, 5000, 100, 3000, 50);
  insert into public.pricing_rates (rule_set_id, service, origin_city_id, destination_city_id,
      weight_from_g, weight_to_g, base_minor, cod_fee_bps, cod_fee_min_minor)
  values (v1, 'intra_city', isb_city, isb_city, 0, 500, 18000, 100, 3000);
  -- account tier (T-095): approved sellers get their own, lower slab
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      cod_fee_bps, cod_fee_min_minor, tier)
  values (v1, 'intra_city', 0, 500, 12000, 100, 3000, 'account');
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 199, 'Empty', u_adm1) returning id into empty_set;

  failed := false;
  begin perform public.activate_rule_set(v1); exception when insufficient_privilege then failed := true; end;
  assert failed, 'maker-checker: creator cannot activate own rule set';

  failed := false;
  begin insert into public.pricing_rule_sets (country_code, version, name, status) values ('PK', 7, 'Sneaky', 'ACTIVE');
  exception when others then failed := true; end;
  assert failed, 'a rule set cannot be inserted directly as ACTIVE';

  -- 2. seller cannot activate; admin 2 can
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.activate_rule_set(v1); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only admins activate pricing';

  perform set_config('request.jwt.claims', json_build_object('sub', u_adm2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.activate_rule_set(empty_set); exception when check_violation then failed := true; end;
  assert failed, 'an empty rule set cannot be activated';
  perform public.activate_rule_set(v1);
  select status into st from public.pricing_rule_sets where id = v1;
  assert st = 'ACTIVE', 'v1 active after second-admin approval';
  select count(*) into n from public.audit_log where entity_id = v1::text and action = 'pricing_activated';
  assert n = 1, 'activation is audited';

  -- 3. frozen once active
  failed := false;
  begin update public.pricing_rates set base_minor = 1 where rule_set_id = v1; exception when check_violation then failed := true; end;
  assert failed, 'rates of an active set cannot be edited';
  failed := false;
  begin delete from public.pricing_rule_sets where id = v1; exception when check_violation then failed := true; end;
  assert failed, 'an active set cannot be deleted';

  -- 4. quotes (seller view)
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pricing_rule_sets;
  assert n = 1, 'seller sees only the active set, not drafts';
  select count(*) into n from public.pricing_rates;
  assert n = 4, 'seller sees active rates';

  q := public.quote_price('intra_city', isb_city, isb_city, 400);
  assert (q->>'delivery_fee_minor')::bigint = 18000, 'route-specific rate wins: ' || q::text;
  assert q->>'currency' = 'PKR', 'currency from country';
  assert (q->>'tax_minor')::bigint = 0 and (q->>'total_minor')::bigint = 18000, 'no tax rule yet, no tax';

  q := public.quote_price('intra_city', isb_city, rwp_city, 400);
  assert (q->>'delivery_fee_minor')::bigint = 20000, 'general slab used off the special route';

  q := public.quote_price('intra_city', isb_city, rwp_city, 500);
  assert (q->>'delivery_fee_minor')::bigint = 20000, 'slab upper bound is inclusive';
  q := public.quote_price('intra_city', isb_city, rwp_city, 501);
  assert (q->>'delivery_fee_minor')::bigint = 25000, 'next slab starts above the bound';

  q := public.quote_price('intra_city', isb_city, rwp_city, 2600);
  assert (q->>'delivery_fee_minor')::bigint = 35000, 'over heaviest slab: base + 2 extra kg: ' || q::text;

  q := public.quote_price('intra_city', isb_city, rwp_city, 400, 100000, 0);
  assert (q->>'cod_fee_minor')::bigint = 3000, 'COD fee floors at the minimum';
  q := public.quote_price('intra_city', isb_city, rwp_city, 400, 1000000, 200000);
  assert (q->>'cod_fee_minor')::bigint = 10000, 'COD fee 1% of 10,000.00';
  assert (q->>'insurance_minor')::bigint = 1000, 'insurance 0.5% of declared value';
  assert (q->>'total_minor')::bigint = 31000, 'total adds up';

  failed := false;
  begin perform public.quote_price('inter_city', isb_city, rwp_city, 400); exception when no_data_found then failed := true; end;
  assert failed, 'no rate for a service means a clear error, not a zero price';
  failed := false;
  begin perform public.quote_price('intra_city', isb_city, rwp_city, 0); exception when check_violation then failed := true; end;
  assert failed, 'weight must be positive';

  -- 5. tax rules: finance only, https source required, province scoped
  failed := false;
  begin insert into public.tax_rules (country_code, name, rate_bps, effective_from, source_url)
    values ('PK', 'Fake', 100, current_date, 'https://example.test/x');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot write tax rules';

  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin insert into public.tax_rules (country_code, name, rate_bps, effective_from, source_url)
    values ('PK', 'No source', 100, current_date, 'http://example.test/x');
  exception when check_violation then failed := true; end;
  assert failed, 'tax rule needs an https source link';
  insert into public.tax_rules (country_code, province, name, rate_bps, effective_from, source_url)
  values ('PK', 'ICT', 'Test service tax', 1600, current_date - 1, 'https://example.test/notification');
  insert into public.tax_rules (country_code, province, name, rate_bps, effective_from, effective_to, source_url)
  values ('PK', 'ICT', 'Expired rate', 500, current_date - 30, current_date - 1, 'https://example.test/old');

  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.quote_price('intra_city', isb_city, isb_city, 400);
  assert (q->>'tax_bps')::int = 1600, 'only the current rule applies';
  assert (q->>'tax_minor')::bigint = 2880 and (q->>'total_minor')::bigint = 20880, 'tax on fees: ' || q::text;
  q := public.quote_price('intra_city', rwp_city, isb_city, 400);
  assert (q->>'tax_minor')::bigint = 0, 'province rule does not apply to another province';

  -- 5b. account tier (T-095): an approved seller gets account prices; others stay walk-in
  execute 'reset role';
  update public.sellers set status = 'active' where id = s_a;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.quote_price('intra_city', isb_city, isb_city, 400);
  assert q->>'tier' = 'account' and (q->>'delivery_fee_minor')::bigint = 12000, 'approved seller pays account rate: ' || q::text;
  q := public.quote_price('intra_city', isb_city, isb_city, 700);
  assert q->>'tier' = 'account' and (q->>'delivery_fee_minor')::bigint = 12000,
    'above the heaviest account slab: that slab plus its per-kg rate (0 here), never walk-in: ' || q::text;
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.quote_price('intra_city', isb_city, isb_city, 400);
  assert q->>'tier' = 'walk_in' and (q->>'delivery_fee_minor')::bigint = 18000, 'no seller account pays walk-in: ' || q::text;
  execute 'reset role';
  update public.sellers set status = 'suspended' where id = s_a;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.quote_price('intra_city', isb_city, isb_city, 400);
  assert q->>'tier' = 'walk_in', 'a suspended seller loses account prices';
  execute 'reset role';
  update public.sellers set status = 'pending' where id = s_a;

  -- 6. booked parcel keeps its price after a rate change
  execute 'reset role';
  q := private.quote('PK', 'intra_city', isb_city, isb_city, 400, 0, 0);
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      delivery_fee_minor, pricing_rule_set_id, price_breakdown)
  values ('PK', s_a, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'buyer@example.test',
      'House 1, Street 2', isb_city, 400, (q->>'delivery_fee_minor')::bigint, v1, q) returning id into p1;
  update public.parcels set state = 'CONFIRMED' where id = p1;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 102, 'New rates', u_adm2) returning id into v2;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor)
  values (v2, 'intra_city', 0, 1000, 21000);
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(v2);
  execute 'reset role';

  select status into st from public.pricing_rule_sets where id = v1;
  assert st = 'RETIRED', 'old set retired when new one goes live';
  select count(*) into n from public.pricing_rule_sets where country_code = 'PK' and status = 'ACTIVE';
  assert n = 1, 'exactly one active set per country';
  failed := false;
  begin update public.pricing_rule_sets set name = 'Edited' where id = v1; exception when check_violation then failed := true; end;
  assert failed, 'retired sets are frozen';

  q := private.quote('PK', 'intra_city', isb_city, isb_city, 400, 0, 0);
  assert (q->>'delivery_fee_minor')::bigint = 21000, 'new bookings use v2';
  q := private.quote('PK', 'intra_city', isb_city, isb_city, 400, 0, 0, v1);
  assert (q->>'delivery_fee_minor')::bigint = 18000, 'old quote reproducible from the retired set';
  select count(*) into n from public.parcels
  where id = p1 and pricing_rule_set_id = v1 and delivery_fee_minor = 18000 and (price_breakdown->>'rule_set_version')::int = 101;
  assert n = 1, 'booked parcel still carries v1 price';
  failed := false;
  begin update public.parcels set delivery_fee_minor = 21000 where id = p1; exception when check_violation then failed := true; end;
  assert failed, 'confirmed parcel price cannot be changed';

  -- 7. privileges
  assert not has_function_privilege('anon', 'public.quote_price(public.service_type, uuid, uuid, int, bigint, bigint)', 'execute'),
    'anon cannot quote';
  assert not has_function_privilege('authenticated', 'private.quote(char, public.service_type, uuid, uuid, int, bigint, bigint, uuid, public.pricing_tier)', 'execute'),
    'private quote is not callable by clients';
  assert not has_function_privilege('authenticated', 'private.caller_pricing_tier()', 'execute'),
    'tier lookup is not callable by clients';

  raise exception 'ALL_TESTS_PASSED';
end $$;
