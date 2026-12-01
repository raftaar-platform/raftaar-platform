-- T-100 staff invites, admin overview and seller application reference. Always rolls back;
-- success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  boss uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); late uuid := gen_random_uuid();
  failed boolean; res text; ov jsonb; isb uuid; s1 uuid;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email)
  select u, 'inv' || i || '@example.test' from unnest(array[boss, adm]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email, preferred_locale)
  select u, 'Invite Person ' || i, 'inv' || i || '@example.test', 'en'
  from unnest(array[boss, adm]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (boss, 'super_admin'), (adm, 'admin');

  execute 'set local role authenticated';

  -- 1. only a super admin (with 2FA) may invite
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.invite_staff('new.finance@example.test', 'finance');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'an admin cannot invite staff';
  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.invite_staff('new.finance@example.test', 'finance');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'a super admin without 2FA cannot invite';

  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.invite_staff('rider@example.test', 'rider');
  exception when check_violation then failed := true; end;
  assert failed, 'only staff roles can be invited';
  res := public.invite_staff(' New.Finance@Example.test ', 'finance');
  assert res = 'invited', 'invite waits for sign-up';
  perform public.invite_staff('new.finance@example.test', 'finance');
  assert (select count(*) from public.staff_invites where email = 'new.finance@example.test') = 1,
    'inviting twice keeps one open invite';
  assert public.invite_staff('inv2@example.test', 'finance') = 'granted', 'existing person is granted at once';

  -- 2. the invite turns into a role when the person signs up
  execute 'reset role';
  insert into auth.users (id, email) values (late, 'new.finance@example.test');
  insert into public.profiles (id, full_name, email, preferred_locale)
  values (late, 'Late Joiner', 'new.finance@example.test', 'en') on conflict (id) do nothing;
  assert exists (select 1 from public.role_assignments where profile_id = late and role = 'finance' and revoked_at is null),
    'role granted on sign-up';
  assert (select accepted_by from public.staff_invites where email = 'new.finance@example.test') = late,
    'invite marked accepted';
  assert exists (select 1 from public.audit_log where action = 'staff_invite_accepted' and entity_id = late::text),
    'acceptance audited';

  -- 3. admin overview and invite list are admin only
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', late, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.admin_overview(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'overview needs an admin';
  assert (select count(*) from public.staff_invites) = 0, 'non-admins see no invites';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  ov := public.admin_overview();
  assert ov ? 'kyc_waiting' and ov ? 'sellers_total' and ov ? 'invites_open', 'overview has the counts';
  assert (select count(*) from public.staff_invites) >= 2, 'admins see invites';

  -- 4. every seller gets a reference such as RXS-000123
  perform set_config('request.jwt.claims', json_build_object('sub', late, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  s1 := public.save_seller_profile('Ref Test Store', isb, 'Shop 1, Blue Area, Islamabad', '+923001112233');
  assert (select application_ref ~ '^RXS-[0-9]{6,}$' from public.sellers where id = s1), 'reference format';

  -- 4b. a super admin can withdraw an open invite; accepted ones stay
  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.invite_staff('typo.address@example.test', 'admin');
  perform public.cancel_staff_invite((select id from public.staff_invites where email = 'typo.address@example.test'));
  assert (select cancelled_at is not null from public.staff_invites where email = 'typo.address@example.test'),
    'invite withdrawn';
  failed := false;
  begin perform public.cancel_staff_invite((select id from public.staff_invites where email = 'new.finance@example.test'));
  exception when check_violation then failed := true; end;
  assert failed, 'an accepted invite cannot be withdrawn';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.cancel_staff_invite(gen_random_uuid()); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only a super admin can withdraw invites';

  -- 5. CNIC files must be photos
  execute 'reset role';
  assert (select allowed_mime_types from storage.buckets where id = 'seller-kyc') = array['image/jpeg', 'image/png'],
    'no PDFs in the CNIC bucket';
  assert not has_function_privilege('anon', 'public.invite_staff(text, public.app_role)', 'execute'), 'anon cannot invite';
  assert not has_function_privilege('authenticated', 'private.apply_staff_invites(uuid, text)', 'execute'),
    'invite helper is internal';

  raise exception 'ALL_TESTS_PASSED';
end $$;
