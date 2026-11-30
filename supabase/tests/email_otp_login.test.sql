-- T-050 email OTP login hook. Always rolls back (queued emails are never sent); success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  r jsonb; n int; nt public.notifications%rowtype; u uuid := gen_random_uuid(); rend record;
begin
  -- a real sign-up (provider = email) gets a profile; a bare row (tests, scripts) does not
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  values (u, 'Ahmed.Login@Example.test', '{"provider":"email","providers":["email"]}', '{"locale":"en"}');
  select count(*) into n from public.profiles where id = u and email = 'ahmed.login@example.test'
    and preferred_locale = 'en' and status = 'pending';
  assert n = 1, 'sign-up creates a pending profile with the chosen language';
  insert into auth.users (id, email) values (gen_random_uuid(), 'bare@example.test');
  select count(*) into n from public.profiles where email = 'bare@example.test';
  assert n = 0, 'rows without an auth provider are left alone';

  -- the hook queues a login email in the person's language
  r := public.auth_send_email_hook(jsonb_build_object(
    'user', jsonb_build_object('id', u, 'email', 'Ahmed.Login@Example.test', 'user_metadata', '{}'::jsonb),
    'email_data', jsonb_build_object('token', '482913', 'email_action_type', 'login')));
  assert r = '{}'::jsonb, 'hook answers success';
  select * into nt from public.notifications where recipient_email = 'ahmed.login@example.test' and template = 'login_otp';
  assert nt.id is not null and nt.locale = 'en' and nt.payload ->> 'code' = '482913', 'login email queued with the code';

  -- the email reads correctly in Urdu as well
  select * into rend from private.render_email('login_otp', 'ur', '{"code": "482913", "minutes": "10"}');
  assert rend.subject = 'Raftaar Express: لاگ اِن کوڈ 482913', 'Urdu subject carries the brand and code';
  assert rend.text_body like '%482913%10 منٹ%' and rend.text_body like '%raftaarexpress.pk%', 'Urdu body: code, expiry, footer';

  -- a person with no profile language gets Urdu
  r := public.auth_send_email_hook('{"user": {"email": "new.person@example.test"}, "email_data": {"token": "123456"}}');
  select count(*) into n from public.notifications where recipient_email = 'new.person@example.test' and locale = 'ur';
  assert n = 1, 'default language is Urdu';

  -- bad events are refused, nothing queued
  r := public.auth_send_email_hook('{"user": {"email": "x@example.test"}, "email_data": {"token": "12ab"}}');
  assert r ? 'error', 'a code that is not 6 digits is refused';
  r := public.auth_send_email_hook('{"user": {}, "email_data": {"token": "123456"}}');
  assert r ? 'error', 'no email address is refused';

  -- only Supabase Auth may call the hook
  assert not has_function_privilege('authenticated', 'public.auth_send_email_hook(jsonb)', 'execute'), 'signed-in users cannot call it';
  assert not has_function_privilege('anon', 'public.auth_send_email_hook(jsonb)', 'execute'), 'visitors cannot call it';
  assert has_function_privilege('supabase_auth_admin', 'public.auth_send_email_hook(jsonb)', 'execute'), 'Auth can call it';

  raise exception 'ALL_TESTS_PASSED';
end $$;
