-- T-146 (ADR 0019): freelance rider COD limit and parcel cap at hand-over, rider and partner
-- security deposits. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); gig uuid := gen_random_uuid(); emp uuid := gen_random_uuid(); f1 uuid := gen_random_uuid();
  isb uuid; node uuid; sel uuid; cur char(3) := 'PKR'; r jsonb; failed boolean; cod text[]; plain text[]; n int; a text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'sd' || i || '@example.test' from unnest(array[hub_u, gig, emp, f1]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Dep ' || i from unnest(array[hub_u, gig, emp, f1]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-94', 'city_hub', 'Test hub D', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.role_assignments (profile_id, role) values (f1, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (gig, node, 'gig'), (emp, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id in (gig, emp);
  update public.riders set active = true where profile_id in (gig, emp);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Deposit Test Shop', 'active', 'approved', 'C', isb) returning id into sel;
  -- 7 parcels with Rs 500 COD and 5 prepaid, all at the hub ready to go out
  for n in 1..12 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
      origin_node_id, destination_node_id, current_node_id)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
      isb, 500, cur, case when n <= 7 then 50000 else 0 end, 15000, node, node, node) returning awb into a;
    update public.parcels set state = 'CONFIRMED' where awb = a;
    update public.parcels set state = 'PICKED' where awb = a;
    update public.parcels set state = 'IN_HUB' where awb = a;
    if n <= 7 then cod := array_append(cod, a); else plain := array_append(plain, a); end if;
  end loop;
  assert private.rider_limits(emp) is null, 'employee has no freelance limits';
  r := private.rider_limits(gig);
  assert (r ->> 'level')::int = 1 and (r ->> 'cash_limit_minor')::bigint = 300000 and (r ->> 'parcel_cap')::int = 10, 'level 1 ' || r::text;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- A. new freelancer: Rs 3,000 of COD = 6 parcels of Rs 500; the 7th is refused
  r := public.dispatch_for_delivery(node, gig, cod);
  assert (select count(*) from jsonb_array_elements(r) e where (e ->> 'ok')::boolean) = 6, 'A: 6 out ' || r::text;
  assert (select count(*) from jsonb_array_elements(r) e where e ->> 'error' = 'RIDER_COD_OVER_LIMIT') = 1, 'A: 7th over limit';

  -- B. at most 10 parcels: 4 prepaid go, the 5th is refused
  r := public.dispatch_for_delivery(node, gig, plain);
  assert (select count(*) from jsonb_array_elements(r) e where (e ->> 'ok')::boolean) = 4, 'B: 4 more ' || r::text;
  assert (select count(*) from jsonb_array_elements(r) e where e ->> 'error' = 'RIDER_PARCEL_CAP') = 1, 'B: 11th capped';

  -- C. the employee rider is not limited this way
  r := public.dispatch_for_delivery(node, emp, cod);
  assert (select count(*) from jsonb_array_elements(r) e where (e ->> 'ok')::boolean) = 1, 'C: employee takes the 7th ' || r::text;

  -- D. deposit: only finance, proof required, Rs 50,000 max, repeat safe; employees cannot post one
  failed := false;
  begin perform public.record_security_deposit(null, gig, 2000000, 'IBFT-551122');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: hub staff cannot record a deposit';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.record_security_deposit(null, gig, 2000000, 'x');
  exception when check_violation then failed := sqlerrm = 'PROOF_REQUIRED'; end;
  assert failed, 'D: bank reference required';
  r := public.record_security_deposit(null, gig, 2000000, 'ibft-551122');
  assert not (r ->> 'repeat')::boolean and (public.record_security_deposit(null, gig, 2000000, 'IBFT-551122') ->> 'repeat')::boolean, 'D: once';
  failed := false;
  begin perform public.record_security_deposit(null, gig, 4000000, 'IBFT-551123');
  exception when check_violation then failed := sqlerrm = 'MORE_THAN_DEPOSIT_MAX'; end;
  assert failed, 'D: over Rs 50,000 refused';
  failed := false;
  begin perform public.record_security_deposit(null, emp, 100000, 'IBFT-551124');
  exception when check_violation then failed := sqlerrm = 'NOT_A_FREELANCE_RIDER'; end;
  assert failed, 'D: employee rider has no deposit';
  failed := false;
  begin perform public.record_security_deposit(node, null, 10000000, 'IBFT-551125');
  exception when check_violation then failed := sqlerrm = 'NOT_A_PARTNER_NODE'; end;
  assert failed, 'D: company hub has no partner deposit';

  -- E. with Rs 20,000 deposited, the limit is Rs 20,000 and the parcel cap is lifted
  r := public.rider_cash_limits(gig);
  assert (r ->> 'cash_limit_minor')::bigint = 2000000 and r ->> 'parcel_cap' is null and (r ->> 'cod_out_minor')::bigint = 300000, 'E: limits ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.dispatch_for_delivery(node, gig, plain);
  assert (select count(*) from jsonb_array_elements(r) e where (e ->> 'ok')::boolean) = 1, 'E: capped parcel now goes ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', gig, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (public.rider_cash_limits() ->> 'deposit_minor')::bigint = 2000000, 'E: rider sees own limits';

  -- F. ledger: deposit sits as a liability against the bank, balanced
  execute 'reset role';
  assert private.deposit_held_minor(null, gig) = 2000000, 'F: Rs 20,000 held';
  assert not exists (select 1 from public.ledger_entries e join public.journals j on j.id = e.journal_id
    where j.kind = 'security_deposit' group by e.journal_id having sum(e.amount_minor) <> 0), 'F: balanced';

  raise exception 'ALL_TESTS_PASSED';
end $$;
