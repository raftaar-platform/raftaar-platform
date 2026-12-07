-- T-143 step 3 (ADR 0016): shortage recovery from commission, monthly statement (only what was
-- earned up to the end of that month), three-person maker-checker payout.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid(); f3 uuid := gen_random_uuid();
  shop uuid := gen_random_uuid(); isb uuid; mux uuid; rs uuid; app uuid; node uuid; jid bigint; cur char(3) := 'PKR';
  last_month date := (date_trunc('month', private.pk_now()) - interval '1 month')::date;
  close jsonb; st jsonb; x jsonb; failed boolean; payout uuid;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into mux from public.cities where name = 'Multan';
  insert into auth.users (id, email) select u, 'pp' || i || '@example.test' from unnest(array[a1, f1, f2, f3, shop]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'PP ' || i from unnest(array[a1, f1, f2, f3, shop]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (f1, 'finance'), (f2, 'finance'), (f3, 'finance');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234501', isb, 'Shop 4, Main Road, G-9 Markaz', '1234');
  execute 'reset role';
  select id into app from public.partner_applications where applicant_id = shop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_partner_application(app, true, 'ISB-OUT-78');
  execute 'reset role';
  select id into node from public.nodes where code = 'ISB-OUT-78';

  -- Last month: Rs 1,000 commission earned (inserted with last month's date; ledger rows are never edited).
  insert into public.journals (kind, currency, reference, idempotency_key)
  values ('partner_commission', cur, 'outlet_booking', 'test:last-month:' || node::text) returning id into jid;
  insert into public.ledger_entries (journal_id, account_id, amount_minor, created_at) values
    (jid, private.ledger_account('COMMISSION_EXPENSE', cur), 100000, last_month + interval '14 days'),
    (jid, private.ledger_account('PARTNER_PAYABLE', cur, p_node => node), -100000, last_month + interval '14 days');
  -- This month: Rs 300 commission and Rs 100 cash in the drawer.
  perform private.post_journal('partner_commission', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMMISSION_EXPENSE', cur), 'amount', 30000),
    jsonb_build_object('account', private.ledger_account('PARTNER_PAYABLE', cur, p_node => node), 'amount', -30000)));
  perform private.post_journal('counter_payment', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => node), 'amount', 10000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -10000)));
  execute 'set local role authenticated';

  -- A. the partner closes the day Rs 10 short; finance recovers it from commission (once)
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  close := public.close_cash_day(node, 9000, 'Gave wrong change to a customer');
  failed := false;
  begin perform public.recover_cash_short((close ->> 'id')::uuid);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: partner cannot recover their own shortage';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  x := public.recover_cash_short((close ->> 'id')::uuid, 'Agreed with the partner');
  assert x ->> 'status' = 'SHORT_RECOVERED' and (x ->> 'amount_minor')::bigint = 1000, 'A: Rs 10 recovered';
  assert (public.recover_cash_short((close ->> 'id')::uuid) ->> 'repeat')::boolean, 'A: double tap';

  -- B. statements: the current month is refused; last month = Rs 1,000 only (this month's Rs 300 and the Rs 10 are not in it)
  failed := false;
  begin perform public.create_partner_statement(node, private.pk_now()::date);
  exception when check_violation then failed := sqlerrm = 'MONTH_NOT_OVER'; end;
  assert failed, 'B: month not over';
  st := public.create_partner_statement(node, last_month);
  assert (st ->> 'amount_minor')::bigint = 100000 and st ->> 'status' = 'DRAFT', 'B: Rs 1,000 ' || st::text;
  payout := (st ->> 'id')::uuid;
  assert (public.create_partner_statement(node, last_month) ->> 'repeat')::boolean, 'B: one statement per month';
  failed := false;
  begin perform public.create_partner_statement(node, (last_month - interval '1 month')::date);
  exception when check_violation then failed := sqlerrm = 'NOTHING_OWED'; end;
  assert failed, 'B: earlier month has nothing (no double pay)';

  -- C. maker-checker: creator cannot approve, approver cannot pay, proof needed, double tap safe
  failed := false;
  begin perform public.approve_partner_payout(payout);
  exception when insufficient_privilege then failed := sqlerrm = 'MAKER_CHECKER'; end;
  assert failed, 'C: maker cannot approve';
  perform set_config('request.jwt.claims', json_build_object('sub', f2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.approve_partner_payout(payout);
  failed := false;
  begin perform public.mark_partner_payout_paid(payout, 'IBFT-778899', '4321');
  exception when insufficient_privilege then failed := sqlerrm = 'MAKER_CHECKER'; end;
  assert failed, 'C: approver cannot pay';
  perform set_config('request.jwt.claims', json_build_object('sub', f3, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.mark_partner_payout_paid(payout, '', '4321');
  exception when check_violation then failed := sqlerrm = 'PROOF_REQUIRED'; end;
  assert failed, 'C: bank reference required';
  x := public.mark_partner_payout_paid(payout, 'ibft-778899', '4321');
  assert x ->> 'status' = 'PAID' and (public.mark_partner_payout_paid(payout, 'IBFT-778899', '4321') ->> 'repeat')::boolean, 'C: paid once';

  -- D. what is still owed = Rs 300 - Rs 10 = Rs 290; overview shows it; journals balance
  x := (select e from jsonb_array_elements(public.partner_settlement_overview()) e where e ->> 'code' = 'ISB-OUT-78');
  assert (x ->> 'owed_minor')::bigint = 29000, 'D: Rs 290 still owed ' || x::text;
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.partner_settlement_overview();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: partner cannot see all partners';
  execute 'reset role';
  assert not exists (select 1 from public.ledger_entries e join public.journals j on j.id = e.journal_id
    where j.kind in ('partner_payout', 'cash_short_recovered') group by e.journal_id having sum(e.amount_minor) <> 0), 'D: balanced';

  raise exception 'ALL_TESTS_PASSED';
end $$;
