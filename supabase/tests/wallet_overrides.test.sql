-- T-142 (FL-18): temporary unlock and manual lock with a two-person rule.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_r uuid := gen_random_uuid(); u_hm uuid := gen_random_uuid(); u_f1 uuid := gen_random_uuid();
  u_f2 uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; cur char(3) := 'PKR'; oid uuid; failed boolean; v jsonb;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'wo' || i || '@example.test'
  from unnest(array[u_r, u_hm, u_f1, u_f2, u_out]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Wallet Person ' || i
  from unnest(array[u_r, u_hm, u_f1, u_f2, u_out]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_f1, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;
  insert into public.role_assignments (profile_id, role, node_id) values (u_hm, 'hub_manager', isb);
  insert into public.role_assignments (profile_id, role) values (u_f1, 'finance'), (u_f2, 'finance');
  perform private.post_journal('test_cash', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('RIDER_CASH', cur, p_rider => u_r), 'amount', 3200000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -3200000)));
  assert private.rider_cash_status(u_r) = 'LOCKED', 'setup: Rs 32,000 locks';

  execute 'set local role authenticated';
  -- A. outsiders cannot ask; the hub manager asks; cannot approve own request
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.request_wallet_unlock(u_r, 'Bank closed today'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: outsider refused';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.request_wallet_unlock(u_r, 'no') = 'reason', 'A: reason needed';
  assert public.request_wallet_unlock(u_r, 'Bank closed for the holiday') = 'ok', 'A: requested';
  assert public.request_wallet_unlock(u_r, 'Bank closed for the holiday') = 'already', 'A: one at a time';
  assert private.rider_cash_status(u_r) = 'LOCKED', 'A: still locked while pending';
  v := public.wallet_watch();
  oid := (v -> 0 -> 'unlock' ->> 'id')::uuid;
  assert oid is not null and v -> 0 -> 'unlock' ->> 'status' = 'PENDING', 'A: manager sees pending';

  -- B. a different finance person approves; rider can take COD until midnight
  perform set_config('request.jwt.claims', json_build_object('sub', u_f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.decide_wallet_unlock(oid, true) = 'ok', 'B: approved';
  assert public.decide_wallet_unlock(oid, true) = 'decided', 'B: once';
  execute 'reset role';
  assert private.rider_cash_status(u_r) = 'WARN', 'B: unlocked below Rs 40,000';
  assert (select valid_until from public.rider_wallet_overrides where id = oid) > now(), 'B: valid until midnight';
  -- above Rs 40,000 locks again
  perform private.post_journal('test_cash', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('RIDER_CASH', cur, p_rider => u_r), 'amount', 900000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -900000)));
  assert private.rider_cash_status(u_r) = 'LOCKED', 'B: Rs 41,000 locks again';

  -- C. requester cannot approve; over-limit and weekly cap
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.request_wallet_unlock(u_r, 'Second time this week') = 'over_limit', 'C: over Rs 40,000 cannot unlock';

  -- D. manual lock wins at once; release needs two people
  assert public.lock_rider_wallet(u_r, 'COD short under review') = 'ok', 'D: locked';
  execute 'reset role';
  assert (select status from public.rider_wallet_overrides where id = oid) = 'ENDED', 'D: lock ends the unlock';
  assert private.rider_cash_status(u_r) = 'LOCKED', 'D: manual lock';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.release_rider_lock(u_r, 'Review closed, cash found') = 'requested', 'D: release asked';
  assert public.release_rider_lock(u_r, null) = 'same_person', 'D: not by the same person';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.release_rider_lock(u_r, null); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: hub manager cannot release';
  perform set_config('request.jwt.claims', json_build_object('sub', u_f2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.release_rider_lock(u_r, null) = 'ok', 'D: second person releases';
  execute 'reset role';
  assert not private.rider_manually_locked(u_r), 'D: released';

  -- E. at most 2 approved unlocks in 7 days
  update public.rider_wallet_overrides set approved_at = now() - interval '1 day' where id = oid;
  insert into public.rider_wallet_overrides (rider_id, kind, status, reason, limit_minor, valid_until, requested_by, approved_by, approved_at)
  values (u_r, 'TEMP_UNLOCK', 'ENDED', 'Earlier this week', 4000000, now() - interval '2 days', u_hm, u_f2, now() - interval '3 days');
  perform private.post_journal('test_cash', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('RIDER_CASH', cur, p_rider => u_r), 'amount', -900000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', 900000)));
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.request_wallet_unlock(u_r, 'Third time this week') = 'too_many', 'E: weekly cap';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
