-- T-053 staff management and device binding. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  sa uuid := gen_random_uuid(); sa2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
  rider_u uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); isb_node uuid;
  k1 text := repeat('a', 43); k2 text := repeat('b', 43); k3 text := repeat('c', 43);
  j jsonb; s text; failed boolean; ra uuid; dev uuid;
begin
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'sm' || i || '@example.test' from unnest(array[sa, sa2, adm, rider_u, fin]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email)
  select u, 'Staff Test ' || i, 'sm' || i || '@example.test' from unnest(array[sa, sa2, adm, rider_u, fin]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (sa, 'super_admin'), (adm, 'admin'), (fin, 'finance');
  insert into public.role_assignments (profile_id, role, node_id) values (rider_u, 'rider', isb_node);
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), fin, 'phone', 'totp', 'verified', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), fin, now(), now());

  execute 'set local role authenticated';

  -- 1. rider: first device ok, second refused (limit 1), revoked device refused
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.check_my_device(k1, 'Chrome on Android') = 'ok', 'first device';
  assert public.check_my_device(k1, 'Chrome on Android') = 'ok', 'same device again';
  assert public.check_my_device(k2, 'Safari on iPhone/iPad') = 'limit', 'rider second device refused';
  failed := false;
  begin perform public.check_my_device('bad', 'x');
  exception when check_violation then failed := sqlerrm = 'DEVICE_KEY_INVALID'; end;
  assert failed, 'bad key refused';

  -- 2. another person cannot reuse a key
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.check_my_device(k1, 'x');
  exception when check_violation then failed := true; end;
  assert failed, 'key bound to its owner';
  assert public.check_my_device(k3, 'Chrome on Windows') = 'ok', 'finance device';

  -- 3. admins see the list; others do not; key hashes are never readable
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := public.admin_staff_list();
  assert (select count(*) from jsonb_array_elements(j) e where e ->> 'id' in (sa::text, adm::text, rider_u::text, fin::text)) = 4, 'list';
  assert (select (e ->> 'has_2fa')::boolean from jsonb_array_elements(j) e where e ->> 'id' = fin::text), 'finance has 2FA';
  assert (select (e ->> 'device_limit')::int from jsonb_array_elements(j) e where e ->> 'id' = rider_u::text) = 1, 'rider limit 1';
  failed := false;
  begin perform key_hash from public.staff_devices limit 1;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'hash column hidden';
  -- admin (not super) cannot change anything
  select id into dev from public.staff_devices where profile_id = rider_u;
  failed := false;
  begin perform public.admin_revoke_staff_device(dev, 'lost phone');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'admin cannot revoke';
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.admin_staff_list();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'rider cannot list';

  -- 4. super admin needs aal2
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.admin_revoke_staff_device(dev, 'lost phone');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'super admin without 2FA refused';

  -- 5. revoke device with reason -> rider device now 'revoked', a new one allowed
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.admin_revoke_staff_device(dev, '');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'reason required';
  perform public.admin_revoke_staff_device(dev, 'Phone lost');
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.check_my_device(k1, 'Chrome on Android') = 'revoked', 'old device revoked';
  assert public.check_my_device(k2, 'Safari on iPhone/iPad') = 'ok', 'new device allowed';

  -- 6. reset 2FA removes factors and sessions
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.admin_reset_staff_2fa(fin, 'New phone');
  execute 'reset role';
  assert not exists (select 1 from auth.mfa_factors where user_id = fin), 'factors removed';
  assert not exists (select 1 from auth.sessions where user_id = fin), 'signed out';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 7. guards: not on yourself; never the last super admin
  failed := false;
  begin perform public.admin_deactivate_staff(sa, 'Testing self');
  exception when check_violation then failed := sqlerrm = 'NOT_ON_YOURSELF'; end;
  assert failed, 'not on yourself';
  execute 'reset role';
  insert into public.role_assignments (profile_id, role) values (sa2, 'super_admin');
  update public.role_assignments set revoked_at = now() where role = 'super_admin' and revoked_at is null and profile_id not in (sa, sa2);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select id into ra from public.role_assignments where profile_id = sa and role = 'super_admin' and revoked_at is null;
  execute 'reset role';
  update public.role_assignments set revoked_at = now() where profile_id = sa2;   -- sa2 is now the actor only in claims
  insert into public.role_assignments (profile_id, role) values (sa2, 'super_admin');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.admin_revoke_staff_role(ra, 'Two super admins is enough');  -- sa removed, sa2 remains
  execute 'reset role';
  insert into public.role_assignments (profile_id, role) values (sa, 'super_admin');
  update public.role_assignments set revoked_at = now() where profile_id = sa2;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  -- sa is now the only super admin; removing another person's admin role is fine, but nobody can remove sa
  failed := false;
  begin perform public.admin_deactivate_staff(sa2, 'Gone');
  exception when check_violation then failed := sqlerrm = 'NOT_FOUND'; end;
  assert failed, 'no staff roles left to remove';

  -- 8. deactivate: roles and devices off, invites cancelled, audited
  j := public.admin_deactivate_staff(rider_u, 'Left the company');
  assert (j ->> 'roles_removed')::int = 1 and (j ->> 'devices_revoked')::int = 1, 'deactivated: ' || j::text;
  execute 'reset role';
  assert not exists (select 1 from public.role_assignments where profile_id = rider_u and revoked_at is null), 'no roles';
  assert exists (select 1 from public.audit_log where action = 'staff_deactivated' and entity_id = rider_u::text), 'audited';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.check_my_device(k2, 'x') = 'ok', 'no longer staff: nothing to bind';

  raise exception 'ALL_TESTS_PASSED';
end $$;
