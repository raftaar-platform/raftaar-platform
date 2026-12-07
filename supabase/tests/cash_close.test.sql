-- T-143 step 1 (ADR 0016): daily bank deposit and cash close at a node.
-- Real-user checks: stranger refused, deposit more than held, slip reused, double tap on deposit
-- and close, a company-run node cannot close short (ADR 0017), open days listed for finance,
-- ledger stays balanced.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  staff uuid := gen_random_uuid(); staff2 uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  isb uuid; n1 uuid; n2 uuid; cur char(3) := 'PKR'; r jsonb; x jsonb; failed boolean; jid bigint;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'cc' || i || '@example.test' from unnest(array[staff, staff2, stranger]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Cash ' || i from unnest(array[staff, staff2, stranger]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-91', 'city_hub', 'Test hub A', isb, 'Asia/Karachi', true) returning id into n1;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-92', 'city_hub', 'Test hub B', isb, 'Asia/Karachi', true) returning id into n2;
  insert into public.role_assignments (profile_id, role, node_id) values (staff, 'counter_agent', n1), (staff2, 'counter_agent', n2);
  -- Rs 1,000 of cash at each node (as if from walk-in fees)
  perform private.post_journal('counter_payment', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => n1), 'amount', 100000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -100000)));
  perform private.post_journal('counter_payment', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => n2), 'amount', 100000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -100000)));
  execute 'set local role authenticated';

  -- A. stranger cannot see or move a node's cash
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.node_cash_position(n1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: stranger cannot see cash';
  failed := false;
  begin perform public.record_bank_deposit(n1, 50000, 'HBL-778899');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: stranger cannot deposit';

  -- B. deposit: not more than held; double tap = same deposit; slip cannot be reused elsewhere
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (public.node_cash_position(n1) ->> 'expected_minor')::bigint = 100000, 'B: Rs 1,000 expected';
  failed := false;
  begin perform public.record_bank_deposit(n1, 150000, 'HBL-778899');
  exception when check_violation then failed := sqlerrm = 'MORE_THAN_CASH_HELD'; end;
  assert failed, 'B: cannot deposit more than held';
  failed := false;
  begin perform public.record_bank_deposit(n1, 60000, 'x');
  exception when check_violation then failed := sqlerrm = 'SLIP_REQUIRED'; end;
  assert failed, 'B: slip number required';
  r := public.record_bank_deposit(n1, 60000, 'hbl-778899');
  x := public.record_bank_deposit(n1, 60000, 'HBL-778899');
  assert (r ->> 'repeat')::boolean = false and (x ->> 'repeat')::boolean and r ->> 'id' = x ->> 'id', 'B: double tap = one deposit';
  assert (public.node_cash_position(n1) ->> 'expected_minor')::bigint = 40000, 'B: Rs 400 left';
  perform set_config('request.jwt.claims', json_build_object('sub', staff2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.record_bank_deposit(n2, 60000, 'HBL-778899');
  exception when check_violation then failed := sqlerrm = 'SLIP_ALREADY_USED'; end;
  assert failed, 'B: slip reused at another node refused';

  -- C. close balanced at node 1; double tap returns the same close
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.close_cash_day(n1, 40000);
  x := public.close_cash_day(n1, 39000, 'second press with a different number');
  assert r ->> 'status' = 'BALANCED' and (x ->> 'repeat')::boolean and x ->> 'id' = r ->> 'id', 'C: one close per day';
  assert public.node_cash_position(n1) -> 'closed_today' ->> 'status' = 'BALANCED', 'C: position shows the close';

  -- D. node 2 (company-run) is Rs 50 short: the day stays open (ADR 0017), nothing written;
  --    staff make up the Rs 50, recount, and the day closes balanced
  perform set_config('request.jwt.claims', json_build_object('sub', staff2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.close_cash_day(n2, 95000, 'Change given wrongly to a customer');
  exception when check_violation then failed := sqlerrm = 'CASH_SHORT_DAY_STAYS_OPEN'; end;
  assert failed, 'D: company node cannot close short';
  assert public.node_cash_position(n2) -> 'closed_today' is null or public.node_cash_position(n2) ->> 'closed_today' is null, 'D: day still open';
  r := public.close_cash_day(n2, 100000);
  assert r ->> 'status' = 'BALANCED', 'D: closes once the full cash is there ' || r::text;

  -- E. unclosed days: finance sees a past day with cash and no close; staff cannot call it
  execute 'reset role';
  insert into public.journals (kind, currency, reference, idempotency_key)
  values ('counter_payment', cur, 'test', 'test:yesterday:' || n1::text) returning id into jid;
  insert into public.ledger_entries (journal_id, account_id, amount_minor, created_at) values
    (jid, private.ledger_account('NODE_CASH', cur, p_node => n1), 20000, now() - interval '2 days'),
    (jid, private.ledger_account('DELIVERY_REVENUE', cur), -20000, now() - interval '2 days');
  insert into public.role_assignments (profile_id, role) values (stranger, 'finance');
  execute 'set local role authenticated';
  failed := false;
  begin perform public.unclosed_cash_days();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'E: counter staff cannot see the list';
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert exists (select 1 from jsonb_array_elements(public.unclosed_cash_days()) u
    where u ->> 'code' = 'TST-HUB-91' and (u ->> 'partner')::boolean = false), 'E: open day listed';
  assert not exists (select 1 from jsonb_array_elements(public.unclosed_cash_days()) u
    where u ->> 'code' = 'TST-HUB-91' and (u ->> 'date')::date = private.pk_now()::date), 'E: today not listed';

  -- F. every journal balances; no shortage reached suspense from a company node
  execute 'reset role';
  assert not exists (select 1 from public.ledger_entries e join public.journals j on j.id = e.journal_id
    where j.kind in ('bank_deposit', 'cash_close_short', 'cash_close_over') group by e.journal_id having sum(e.amount_minor) <> 0), 'F: balanced';
  assert not exists (select 1 from public.cash_closes where node_id in (n1, n2) and status = 'SHORT_PENDING'), 'F: no short close';

  raise exception 'ALL_TESTS_PASSED';
end $$;
