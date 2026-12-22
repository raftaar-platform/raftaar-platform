-- Seller tax deduction certificate. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  v_u uuid := gen_random_uuid(); v_o uuid := gen_random_uuid(); v_adm uuid := gen_random_uuid();
  v_city uuid; v_node uuid; v_s uuid; v_s2 uuid; v_p uuid; v_it uuid; v_st uuid; v_c jsonb; v_failed boolean;
  v_today date := private.pk_now()::date;
begin
  select id into v_node from public.nodes where code = 'ISB-HUB-01';
  select id into v_city from public.cities where name = 'Islamabad' and country_code = 'PK';
  select id into v_it from public.withholding_rules where kind = 'income_tax' order by effective_from desc limit 1;
  select id into v_st from public.withholding_rules where kind = 'sales_tax' order by effective_from desc limit 1;
  insert into auth.users (id, email) values (v_u, 'tc1@example.test'), (v_o, 'tc2@example.test'), (v_adm, 'tc3@example.test');
  insert into public.profiles (id, full_name) values (v_u, 'Ahmed'), (v_o, 'Other'), (v_adm, 'Fin') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, ntn, strn, atl_status)
  values ('Cert Shop', 'active', 'approved', 'C', v_city, '1234567-8', '1234567890123', 'ACTIVE') returning id into v_s;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', v_city) returning id into v_s2;
  insert into public.role_assignments (profile_id, role, seller_id) values (v_u, 'seller_owner', v_s), (v_o, 'seller_owner', v_s2);
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
    receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
    origin_node_id, destination_node_id, current_node_id)
  values ('PK', v_s, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
    v_city, 500, 'PKR', 1000000, 15000, v_node, v_node, v_node) returning id into v_p;
  insert into public.cod_withholdings (parcel_id, rule_id, seller_id, kind, base_minor, atl_status, rate_bps, amount_minor)
  values (v_p, v_it, v_s, 'income_tax', 1000000, 'ACTIVE', 200, 20000),
         (v_p, v_st, v_s, 'sales_tax', 1000000, 'ACTIVE', 200, 20000);
  insert into public.wht_deposits (kind, period_from, period_to, cpr_number, amount_minor, deposited_on, status, recorded_by)
  values ('income_tax', v_today - 5, v_today + 5, 'CPR-TEST-001', 20000, v_today, 'POSTED', v_adm),
         ('sales_tax', v_today - 5, v_today + 5, 'CPR-TEST-002', 20000, v_today, 'PENDING', v_adm);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
  assert public.my_tax_certificate(v_today, v_today - 1) ->> 'result' = 'period', 'bad period';
  assert public.my_tax_certificate(v_today - 400, v_today) ->> 'result' = 'period', 'too long';
  v_c := public.my_tax_certificate(v_today - 1, v_today);
  assert v_c ->> 'result' = 'ok', 'ok';
  assert v_c -> 'seller' ->> 'ntn' = '1234567-8', 'ntn';
  assert (v_c -> 'totals' -> 'income_tax' ->> 'amount_minor')::bigint = 20000, 'income tax total';
  assert (v_c -> 'totals' -> 'sales_tax' ->> 'amount_minor')::bigint = 20000, 'sales tax total';
  assert jsonb_array_length(v_c -> 'lines') = 2, 'two lines';
  assert jsonb_array_length(v_c -> 'deposits') = 1 and v_c -> 'deposits' -> 0 ->> 'cpr' = 'CPR-TEST-001', 'posted deposit only';

  -- another seller sees none of it
  perform set_config('request.jwt.claims', json_build_object('sub', v_o, 'role', 'authenticated')::text, true);
  v_c := public.my_tax_certificate(v_today - 1, v_today);
  assert jsonb_array_length(v_c -> 'lines') = 0 and v_c -> 'totals' = '{}'::jsonb, 'isolated';

  -- not a seller
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  v_failed := false;
  begin perform public.my_tax_certificate(v_today - 1, v_today); exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'not seller refused';
  raise exception 'ALL_TESTS_PASSED';
end $$;
