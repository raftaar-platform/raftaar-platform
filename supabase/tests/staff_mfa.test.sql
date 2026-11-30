-- T-051 staff 2FA tests (FL-01). Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  adm uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); hub uuid := gen_random_uuid();
  sel uuid := gen_random_uuid(); failed boolean;
begin
  insert into auth.users (id, email)
  select u, 'mfa' || i || '@example.test' from unnest(array[adm, fin, hub, sel]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email, preferred_locale)
  select u, 'MFA Person ' || i, 'mfa' || i || '@example.test', 'en'
  from unnest(array[adm, fin, hub, sel]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin'), (fin, 'finance');

  execute 'set local role authenticated';

  -- 1. admin without a second factor: no admin rights, told to verify
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert not private.is_admin(), 'admin role needs 2FA';
  assert public.my_staff_mfa_status() = 'required', 'admin is sent to 2FA';
  failed := false;
  begin perform * from public.seller_kyc_queue(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'admin RPCs refuse a session without 2FA';

  -- 2. the same admin after the second factor
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert private.is_admin(), 'admin role counts after 2FA';
  assert public.my_staff_mfa_status() = 'verified', 'verified status';
  perform * from public.seller_kyc_queue();

  -- 3. finance is covered too; a missing aal claim counts as no 2FA
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  assert not private.has_any_role(array['finance']::public.app_role[]), 'finance needs 2FA';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert private.has_any_role(array['finance']::public.app_role[]), 'finance after 2FA';

  -- 4. roles that do not need 2FA are unchanged; non-staff see 'none'
  execute 'reset role';
  insert into public.role_assignments (profile_id, role, node_id)
  select hub, 'hub_staff', id from public.nodes limit 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert private.has_any_role(array['hub_staff']::public.app_role[]), 'hub staff work without 2FA';
  assert public.my_staff_mfa_status() = 'none', 'hub staff are not sent to 2FA';
  perform set_config('request.jwt.claims', json_build_object('sub', sel, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.my_staff_mfa_status() = 'none', 'sellers are not sent to 2FA';

  -- 5. a revoked admin stays out even with 2FA
  execute 'reset role';
  update public.role_assignments set revoked_at = now() where profile_id = adm;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert not private.is_admin(), 'revoked admin has no rights';
  assert public.my_staff_mfa_status() = 'none', 'revoked admin is not staff';

  -- 6. privileges
  execute 'reset role';
  assert not has_function_privilege('anon', 'public.my_staff_mfa_status()', 'execute'), 'anon cannot call';
  assert not has_function_privilege('authenticated', 'private.session_has_mfa()', 'execute'),
    'helper is internal';

  raise exception 'ALL_TESTS_PASSED';
end $$;
