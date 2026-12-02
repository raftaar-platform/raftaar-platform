-- T-114 staff invite email and resend. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  sa uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); inv uuid; r text; failed boolean; n int; rec record;
begin
  insert into auth.users (id, email) values (sa, 'si1@example.test'), (adm, 'si2@example.test');
  insert into public.profiles (id, full_name, email) values (sa, 'Invite Test 1', 'si1@example.test'), (adm, 'Invite Test 2', 'si2@example.test')
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (sa, 'super_admin'), (adm, 'admin');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.invite_staff('New.Person+ops@Example.test', 'finance');
  assert r = 'invited', 'invited';
  execute 'reset role';
  select * into rec from public.notifications where template = 'staff_invite' and recipient_email = 'new.person+ops@example.test';
  assert rec.payload ->> 'role' = 'Finance' and rec.payload ->> 'link' like '%/login?lang=ur&email=new.person%2Bops@example.test', 'email queued: ' || rec.payload::text;
  select id into inv from public.staff_invites where email = 'new.person+ops@example.test' and cancelled_at is null;
  assert (select send_count from public.staff_invites where id = inv) = 1, 'counted';
  select * into rec from private.render_email('staff_invite', 'ur', rec.payload);
  assert rec.subject like 'Raftaar Express: %Finance%' and rec.text_body like '%/login?lang=ur&email=%', 'renders';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.resend_staff_invite(inv); exception when check_violation then failed := sqlerrm = 'SENT_RECENTLY'; end;
  assert failed, 'too soon';
  execute 'reset role';
  update public.staff_invites set last_sent_at = now() - interval '11 minutes' where id = inv;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.resend_staff_invite(inv);
  execute 'reset role';
  select count(*) into n from public.notifications where template = 'staff_invite' and recipient_email = 'new.person+ops@example.test';
  assert n = 2, 'resent';
  update public.staff_invites set last_sent_at = now() - interval '11 minutes', send_count = 5 where id = inv;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.resend_staff_invite(inv); exception when check_violation then failed := sqlerrm = 'TOO_MANY_SENDS'; end;
  assert failed, 'max 5';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.resend_staff_invite(inv); exception when insufficient_privilege then failed := true; end;
  assert failed, 'admin cannot resend';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.invite_staff('si2@example.test', 'finance');
  assert r = 'granted', 'existing account granted';
  execute 'reset role';
  assert not exists (select 1 from public.notifications where template = 'staff_invite' and recipient_email = 'si2@example.test'), 'no invite email when granted at once';
  raise exception 'ALL_TESTS_PASSED';
end $$;
