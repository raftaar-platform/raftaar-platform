-- T-150 slice 2: app errors, SLO watch, alerts, status. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); usr uuid := gen_random_uuid();
  e public.app_errors; v_n bigint; v_ok boolean; st jsonb; failed boolean; r text; v_opened int;
begin
  insert into auth.users (id, email) values (adm, 'sh1@example.test'), (usr, 'sh2@example.test');
  insert into public.profiles (id, full_name, email) values (adm, 'SH Admin', 'sh1@example.test'), (usr, 'SH User', 'sh2@example.test')
    on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  update public.notifications set status = 'SENT', sent_at = now() where status = 'PENDING';

  -- A. anyone can report an error; repeats are counted; personal data masked
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform public.log_app_error('client', '/track?awb=RE123', 'Failed for ahmed@example.test order 1234567', 'abc123');
  perform public.log_app_error('client', '/track', 'Failed again', 'abc123');
  execute 'reset role';
  select * into e from public.app_errors where digest = 'abc123';
  assert e.occurrences = 2 and e.path = '/track', 'A: grouped by digest, query string dropped';
  assert e.message = 'Failed for [email] order [n]', 'A: masked: ' || e.message;

  -- B. a stuck email opens one alert and emails admins; it clears when fixed
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key, send_after)
  values ('EMAIL', 'buyer@example.test', 'system_alert', 'en', '{}', 'sh-test-stuck', now() - interval '40 minutes');
  select ok into v_ok from private.slo_checks() where check_name = 'email_queue';
  assert not v_ok, 'B: email queue check fails';
  v_opened := private.run_slo_watch();
  perform private.run_slo_watch();
  select count(*) into v_n from public.system_alerts where check_name = 'email_queue' and resolved_at is null;
  assert v_n = 1, 'B: exactly one open alert';
  assert exists (select 1 from public.notifications where template = 'system_alert' and recipient_id = adm
                 and payload ->> 'state' = 'opened' and payload ->> 'label' like 'Oldest unsent email%'), 'B: admin emailed';
  assert (select count(*) from public.notifications where template = 'system_alert' and recipient_id = adm
          and payload ->> 'state' = 'opened' and payload ->> 'label' like 'Oldest unsent email%') = 1, 'B: emailed once';

  -- C. public status shows emails slow, with no numbers
  execute 'set local role anon';
  st := public.system_status();
  assert (st ->> 'emails')::boolean = false and (st ->> 'database')::boolean, 'C: status shows emails down';
  assert not (st::text ~ 'minutes'), 'C: no numbers or labels';
  execute 'reset role';

  update public.notifications set status = 'SENT', sent_at = now() where status = 'PENDING';
  perform private.run_slo_watch();
  assert not exists (select 1 from public.system_alerts where check_name = 'email_queue' and resolved_at is null), 'B: cleared';
  assert exists (select 1 from public.notifications where template = 'system_alert' and recipient_id = adm
                 and payload ->> 'state' = 'cleared'), 'B: cleared email';

  -- D. forced test alert: admin only, emails, then clears on the next watch run
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', usr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.send_test_alert(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: non-admin refused';
  failed := false;
  begin perform public.admin_health(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: health view admin only';
  assert (select count(*) from public.app_errors) = 0, 'D: errors hidden from non-admins';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.send_test_alert();
  assert r = 'ok', 'D: test alert sent';
  assert public.send_test_alert() = 'already_open', 'D: one at a time';
  assert (select count(*) from public.admin_health()) = 7, 'D: seven checks';
  assert (select count(*) from public.app_errors) >= 1, 'D: admin reads errors';
  execute 'reset role';
  assert exists (select 1 from public.notifications where template = 'system_alert' and recipient_id = adm
                 and payload ->> 'label' like 'Test alert%'), 'D: test email queued';
  perform private.run_slo_watch();
  assert not exists (select 1 from public.system_alerts where check_name = 'test_alert' and resolved_at is null), 'D: test alert cleared';

  raise exception 'ALL_TESTS_PASSED';
end $$;
