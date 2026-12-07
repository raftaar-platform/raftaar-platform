-- T-143 step 3 (ADR 0016, 0018): no short close at a partner, old shortage recovered from commission,
-- statement held while cash days are open or the security deposit is due, monthly statement (only what was
-- earned up to the end of that month), three-person maker-checker payout.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid(); f3 uuid := gen_random_uuid();
  shop uuid := gen_random_uuid(); isb uuid; mux uuid; rs uuid; app uuid; node uuid; jid bigint; cur char(3) := 'PKR';
  last_month date := (date_trunc('month', private.pk_now()) - interval '1 month')::date;
  close jsonb; st jsonb; x jsonb; failed boolean; payout uuid; old_close uuid;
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

  -- A. ADR 0018: the partner cannot close the day short either. A shortage left from before the
  --    rule (SHORT_PENDING) is still recovered from commission by finance, once.
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.close_cash_day(node, 9000, 'Gave wrong change to a customer');
  exception when check_violation then failed := sqlerrm = 'CASH_SHORT_DAY_STAYS_OPEN'; end;
  assert failed, 'A: partner cannot close short';
  execute 'reset role';
  -- an old shortage (5 days ago) and cash taken 3 days ago with no close since
  perform private.post_journal('cash_close_short', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('SUSPENSE', cur), 'amount', 1000),
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => node), 'amount', -1000)));
  insert into public.cash_closes (node_id, business_date, expected_minor, counted_minor, currency, reason, status, closed_by)
  values (node, private.pk_now()::date - 5, 1000, 0, cur, 'Old shortage before ADR 0018', 'SHORT_PENDING', shop) returning id into old_close;
  insert into public.journals (kind, currency, reference, idempotency_key)
  values ('counter_payment', cur, 'test', 'test:3-days:' || node::text) returning id into jid;
  insert into public.ledger_entries (journal_id, account_id, amount_minor, created_at) values
    (jid, private.ledger_account('NODE_CASH', cur, p_node => node), 5000, now() - interval '3 days'),
    (jid, private.ledger_account('DELIVERY_REVENUE', cur), -5000, now() - interval '3 days');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.recover_cash_short(old_close);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: partner cannot recover their own shortage';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  x := public.recover_cash_short(old_close, 'Agreed with the partner');
  assert x ->> 'status' = 'SHORT_RECOVERED' and (x ->> 'amount_minor')::bigint = 1000, 'A: Rs 10 recovered';
  assert (public.recover_cash_short(old_close) ->> 'repeat')::boolean, 'A: double tap';

  -- A2. payment held while the day with cash 3 days ago is not accounted for; closing today settles it
  failed := false;
  begin perform public.create_partner_statement(node, last_month);
  exception when check_violation then failed := sqlerrm = 'OPEN_CASH_DAYS'; end;
  assert failed, 'A2: statement held for open cash days';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  close := public.close_cash_day(node, 14000);
  assert close ->> 'status' = 'BALANCED', 'A2: full cash closes ' || close::text;
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- A3. ADR 0019: no statement until the Rs 100,000 security deposit is held
  failed := false;
  begin perform public.create_partner_statement(node, last_month);
  exception when check_violation then failed := sqlerrm = 'DEPOSIT_DUE'; end;
  assert failed, 'A3: deposit due';
  perform public.record_security_deposit(node, null, 10000000, 'IBFT-990011');
  assert (select (e ->> 'deposit_due_minor')::bigint from jsonb_array_elements(public.partner_settlement_overview()) e
          where e ->> 'code' = 'ISB-OUT-78') = 0, 'A3: deposit in full';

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
