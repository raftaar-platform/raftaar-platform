-- T-074 (customers, ADR 0038): Rs 50 credit for the new customer at once, taken off the first
-- booking (the rider collects Rs 50 less, revenue unchanged); Rs 50 for the referrer when that
-- booking is delivered and paid; a cancelled unpaid booking gives credit back.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); ca uuid := gen_random_uuid(); cb uuid := gen_random_uuid();
  hub uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  isb uuid; isb_node uuid; rs uuid; r jsonb; code_a text; code_b text; awb1 text; awb3 text; p uuid;
  d date := (private.pk_now())::date + 1;
begin
  delete from public.tax_rules;
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id into isb from public.cities where name = 'Islamabad';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'crf' || i || '@example.test'
  from unnest(array[a1, a2, ca, cb, hub, rider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Cust ' || i
  from unnest(array[a1, a2, ca, cb, hub, rider]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub, 'hub_staff', isb_node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, isb_node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', a1, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 925, 'Referral test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- A. codes: own code refused, wrong code refused, B uses A's code and gets Rs 50; ring refused
  perform set_config('request.jwt.claims', json_build_object('sub', ca, 'role', 'authenticated')::text, true);
  code_a := public.my_customer_referral_code();
  assert code_a ~ '^RC-[A-HJ-NP-Z2-9]{6}$' and public.my_customer_referral_code() = code_a, 'A: stable code';
  assert public.apply_customer_referral_code(code_a) = 'self', 'A: own code';
  perform set_config('request.jwt.claims', json_build_object('sub', cb, 'role', 'authenticated')::text, true);
  assert public.apply_customer_referral_code('RD-ABCDEF') = 'code', 'A: rider code is not a customer code';
  assert public.apply_customer_referral_code(lower(replace(code_a, '-', ''))) = 'ok', 'A: B uses A''s code';
  assert public.apply_customer_referral_code(code_a) = 'already', 'A: once';
  assert (select sum(amount_minor) from public.customer_credits) = 5000, 'A: B has Rs 50';
  code_b := public.my_customer_referral_code();
  perform set_config('request.jwt.claims', json_build_object('sub', ca, 'role', 'authenticated')::text, true);
  assert public.apply_customer_referral_code(code_b) = 'ring', 'A: ring';

  -- B. B's first booking costs Rs 50 less; the second costs the full price
  perform set_config('request.jwt.claims', json_build_object('sub', cb, 'role', 'authenticated')::text, true);
  r := public.customer_book_pickup('Bilal', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Street 9, G-9, Islamabad', isb, 800, d, 'morning', 'crf-key-0001');
  awb1 := r ->> 'awb';
  assert (r ->> 'total_minor')::bigint = 20000 and (r ->> 'credit_minor')::bigint = 5000, 'B: Rs 200 to pay ' || r::text;
  assert (select sum(amount_minor) from public.customer_credits) = 0, 'B: credit used';
  r := public.customer_book_pickup('Bilal', '+923001234567', 'House 1, Street 7, F-7, Islamabad', isb,
    'Sana', '+923111234567', 'Flat 3, Street 9, G-9, Islamabad', isb, 800, d, 'evening', 'crf-key-0002');
  assert (r ->> 'total_minor')::bigint = 25000 and (r ->> 'credit_minor')::bigint = 0, 'B: second at full price';
  assert (select (b ->> 'total_minor')::bigint from jsonb_array_elements(public.my_customer_bookings()) b
          where b ->> 'awb' = awb1) = 20000, 'B: list shows Rs 200';

  -- C. the hub collects Rs 200; revenue stays Rs 250; the credit account nets to zero
  perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated')::text, true);
  r := public.collect_customer_fee(isb_node, awb1, 'cash');
  assert (r ->> 'total_minor')::bigint = 20000, 'C: Rs 200 collected ' || r::text;
  execute 'reset role';
  assert (select amount_minor from public.counter_transactions t join public.parcels x on x.id = t.parcel_id where x.awb = awb1) = 20000, 'C: receipt Rs 200';
  assert (select sum(l.amount_minor) from public.ledger_entries l join public.counter_transactions t on t.journal_id = l.journal_id
          join public.parcels x on x.id = t.parcel_id where x.awb = awb1) = 0, 'C: journal balances';
  assert (select -sum(l.amount_minor) from public.ledger_entries l join public.ledger_accounts a on a.id = l.account_id
          join public.counter_transactions t on t.journal_id = l.journal_id join public.parcels x on x.id = t.parcel_id
          where x.awb = awb1 and a.type = 'DELIVERY_REVENUE') = 25000, 'C: revenue Rs 250';

  -- D. delivered and paid: Rs 50 to A, once
  select id into p from public.parcels where awb = awb1;
  update public.parcels set state = 'CONFIRMED' where id = p;
  update public.parcels set state = 'PICKED' where id = p;
  update public.parcels set state = 'IN_HUB', current_node_id = isb_node where id = p;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = rider where id = p;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  assert (select amount_minor from public.customer_credits where profile_id = ca and kind = 'REFERRER') = 5000, 'D: Rs 50 to A';
  assert (select status from public.customer_referrals where referred_profile_id = cb) = 'REWARDED', 'D: rewarded';

  -- E. A books with the credit, then cancels before paying: credit comes back
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ca, 'role', 'authenticated')::text, true);
  r := public.customer_book_pickup('Ahmed', '+923001234568', 'House 2, Street 7, F-7, Islamabad', isb,
    'Ali', '+923111234568', 'Flat 4, Street 9, G-9, Islamabad', isb, 800, d, 'morning', 'crf-key-0003');
  awb3 := r ->> 'awb';
  assert (r ->> 'credit_minor')::bigint = 5000, 'E: A uses Rs 50';
  assert (select count(*) from public.customer_credits) = 2, 'E: A sees only own credits';
  execute 'reset role';
  update public.parcels set state = 'CANCELLED' where awb = awb3;
  assert private.customer_credit_balance(ca) = 5000, 'E: credit back';

  -- F. staff cannot read customers' credit
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.customer_credits) = 0, 'F: hub sees no credits';

  raise exception 'ALL_TESTS_PASSED';
end $$;
