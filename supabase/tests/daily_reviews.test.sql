-- T-203: daily reviews. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  v_adm uuid := gen_random_uuid(); v_fin uuid := gen_random_uuid(); v_today date := private.pk_now()::date;
  v_failed boolean;
begin
  insert into auth.users (id, email) values (v_adm, 'dr1@example.test'), (v_fin, 'dr2@example.test');
  insert into public.profiles (id, full_name) values (v_adm, 'Admin'), (v_fin, 'Finance') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (v_adm, 'admin'), (v_fin, 'finance');

  execute 'set local role authenticated';
  -- A. finance can read but not record
  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_failed := false;
  begin perform public.record_daily_review(v_today, 'x', null);
  exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: finance refused';

  -- B. admin records; dates limited; second save updates the same day
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.record_daily_review(v_today + 1, null, null) = 'date', 'B: future';
  assert public.record_daily_review(v_today - 31, null, null) = 'date', 'B: too old';
  assert public.record_daily_review(v_today - 1, 'RTO high in RWP', 'Call two sellers') = 'ok', 'B: first';
  assert public.record_daily_review(v_today - 1, 'RTO high in RWP, checked', 'Done') = 'ok', 'B: update';
  assert (select count(*) from public.daily_reviews where review_date = v_today - 1) = 1, 'B: one row';
  assert (select actions from public.daily_reviews where review_date = v_today - 1) = 'Done', 'B: updated';
  assert (select kpi ? 'rto' from public.daily_reviews where review_date = v_today - 1), 'B: snapshot';

  -- C. finance reads it
  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.daily_reviews where review_date = v_today - 1) = 1, 'C: finance reads';

  raise exception 'ALL_TESTS_PASSED';
end $$;
