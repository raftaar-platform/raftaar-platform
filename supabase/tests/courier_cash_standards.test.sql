-- T-145 (ADR 0018): a rider holding COD from an earlier day, or over the cash limit, gets no new run.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); rider_u uuid := gen_random_uuid();
  isb uuid; node uuid; cur char(3) := 'PKR'; jid bigint; r jsonb; failed boolean;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'ccs' || i || '@example.test' from unnest(array[hub_u, rider_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Std ' || i from unnest(array[hub_u, rider_u]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-93', 'city_hub', 'Test hub C', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider_u, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = rider_u;
  update public.riders set active = true where profile_id = rider_u;

  -- Rider collected Rs 500 COD two days ago and never handed it in.
  insert into public.journals (kind, currency, reference, idempotency_key)
  values ('cod_collected', cur, 'test', 'test:old-cod:' || rider_u::text) returning id into jid;
  insert into public.ledger_entries (journal_id, account_id, amount_minor, created_at) values
    (jid, private.ledger_account('RIDER_CASH', cur, p_rider => rider_u), 50000, now() - interval '2 days'),
    (jid, private.ledger_account('SUSPENSE', cur), -50000, now() - interval '2 days');
  assert private.rider_old_cash_minor(rider_u) = 50000, 'old cash Rs 500';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- A. no new run while yesterday's COD is still with the rider
  failed := false;
  begin perform public.dispatch_for_delivery(node, rider_u, array['RX000000000']);
  exception when check_violation then failed := sqlerrm = 'RIDER_COD_NOT_SETTLED'; end;
  assert failed, 'A: old COD blocks dispatch';

  -- B. part handed in: still blocked; all handed in: the gate opens (unknown AWB reported per parcel)
  perform public.record_cash_deposit(rider_u, node, 20000);
  failed := false;
  begin perform public.dispatch_for_delivery(node, rider_u, array['RX000000000']);
  exception when check_violation then failed := sqlerrm = 'RIDER_COD_NOT_SETTLED'; end;
  assert failed, 'B: part deposit is not enough';
  perform public.record_cash_deposit(rider_u, node, 30000);
  r := public.dispatch_for_delivery(node, rider_u, array['RX000000000']);
  assert r -> 0 ->> 'error' = 'NOT_FOUND', 'B: gate open after full deposit ' || r::text;

  -- C. today's cash over the Rs 30,000 limit (BR-02) also blocks a new run
  execute 'reset role';
  perform private.post_journal('cod_collected', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('RIDER_CASH', cur, p_rider => rider_u), 'amount', 3000000),
    jsonb_build_object('account', private.ledger_account('SUSPENSE', cur), 'amount', -3000000)));
  assert private.rider_old_cash_minor(rider_u) = 0, 'C: today cash is not old';
  execute 'set local role authenticated';
  failed := false;
  begin perform public.dispatch_for_delivery(node, rider_u, array['RX000000000']);
  exception when check_violation then failed := sqlerrm = 'RIDER_CASH_LIMIT'; end;
  assert failed, 'C: over the cash limit';

  raise exception 'ALL_TESTS_PASSED';
end $$;
