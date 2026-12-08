-- T-143 step 4 (ADR 0016, IFRS 15): onboarding fee to deferred income, released 1/12 a month.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); f1 uuid := gen_random_uuid(); shop uuid := gen_random_uuid();
  isb uuid; app uuid; node uuid; r jsonb; failed boolean; got int; fee uuid; m0 date;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'of' || i || '@example.test' from unnest(array[a1, f1, shop]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'OF ' || i from unnest(array[a1, f1, shop]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (f1, 'finance');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234502', isb, 'Shop 5, Main Road, G-9 Markaz', '1234');
  execute 'reset role';
  select id into app from public.partner_applications where applicant_id = shop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_partner_application(app, true, 'ISB-OUT-79');
  execute 'reset role';
  select id into node from public.nodes where code = 'ISB-OUT-79';
  execute 'set local role authenticated';

  -- A. only finance; only Rs 50,000 or 25,000; proof required; repeat safe; one fee per outlet
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.record_onboarding_fee(node, 5000000, 'IBFT-330011');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: partner cannot record';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.record_onboarding_fee(node, 3000000, 'IBFT-330011');
  exception when check_violation then failed := sqlerrm = 'FEE_MUST_BE_50000_OR_25000'; end;
  assert failed, 'A: only the two fees';
  failed := false;
  begin perform public.record_onboarding_fee(node, 5000000, '');
  exception when check_violation then failed := sqlerrm = 'PROOF_REQUIRED'; end;
  assert failed, 'A: bank reference required';
  r := public.record_onboarding_fee(node, 5000000, 'ibft-330011');
  fee := (r ->> 'id')::uuid;
  assert (public.record_onboarding_fee(node, 5000000, 'IBFT-330011') ->> 'repeat')::boolean, 'A: repeat safe';
  failed := false;
  begin perform public.record_onboarding_fee(node, 2500000, 'IBFT-330012');
  exception when check_violation then failed := sqlerrm = 'FEE_ALREADY_RECORDED'; end;
  assert failed, 'A: one fee per outlet';

  -- B. nothing is income in the month of receipt; after 3 ended months, 3 parts; repeat adds none
  execute 'reset role';
  m0 := date_trunc('month', private.pk_now())::date;
  assert private.release_onboarding_fees(m0 + 10) = 0, 'B: current month not released';
  got := private.release_onboarding_fees((m0 + interval '3 months')::date);
  assert got = 3, 'B: 3 months released, got ' || got;
  assert private.release_onboarding_fees((m0 + interval '3 months')::date) = 0, 'B: repeat releases nothing';
  assert (select sum(amount_minor) from public.onboarding_fee_releases where fee_id = fee) = 3 * 416666, 'B: 3 x Rs 4,166.66';

  -- C. a year later everything is income, the parts add up to the fee exactly, the last takes the remainder
  got := private.release_onboarding_fees((m0 + interval '13 months')::date);
  assert got = 9, 'C: the other 9 months, got ' || got;
  assert (select sum(amount_minor) from public.onboarding_fee_releases where fee_id = fee) = 5000000, 'C: total = fee';
  assert (select amount_minor from public.onboarding_fee_releases where fee_id = fee and month_no = 12) = 416674, 'C: last part';
  assert private.release_onboarding_fees((m0 + interval '24 months')::date) = 0, 'C: never more than 12';

  -- D. journals balance
  assert not exists (select 1 from public.ledger_entries e join public.journals j on j.id = e.journal_id
    where j.kind in ('onboarding_fee', 'onboarding_fee_release') group by e.journal_id having sum(e.amount_minor) <> 0), 'D: balanced';

  raise exception 'ALL_TESTS_PASSED';
end $$;
