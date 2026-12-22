-- T-200: hands-on training checks. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  v_mgr uuid := gen_random_uuid(); v_staff uuid := gen_random_uuid(); v_fin uuid := gen_random_uuid();
  v_isb uuid; v_res text; v_status jsonb; v_row jsonb; v_failed boolean;
begin
  select id into v_isb from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (v_mgr, 'tr1@example.test'), (v_staff, 'tr2@example.test'), (v_fin, 'tr3@example.test');
  insert into public.profiles (id, full_name) values (v_mgr, 'Trainer Ahmed'), (v_staff, 'Staff Bilal'), (v_fin, 'Fin Sana')
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role, node_id) values (v_mgr, 'hub_manager', v_isb), (v_staff, 'hub_staff', v_isb);
  insert into public.role_assignments (profile_id, role) values (v_fin, 'finance');

  execute 'set local role authenticated';
  -- A. hub staff cannot record checks
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_failed := false;
  begin perform public.record_training_check(v_fin, 'finance', true, null);
  exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: staff refused';
  v_failed := false;
  begin perform public.training_status();
  exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: staff cannot list';

  -- B. trainer records; cannot sign own; bad card refused
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.record_training_check(v_mgr, 'hub_manager', true, null) = 'self', 'B: self';
  assert public.record_training_check(v_staff, 'cooking', true, null) = 'card', 'B: card';
  assert public.record_training_check(gen_random_uuid(), 'rider', true, null) = 'not_found', 'B: unknown person';
  assert public.record_training_check(v_staff, 'hub_origin', false, 'seal number typed wrong') = 'ok', 'B: first try';
  assert public.record_training_check(v_staff, 'hub_origin', true, null) = 'ok', 'B: retry passed';

  -- C. status shows latest result per card and the roles
  v_status := public.training_status();
  select x into v_row from jsonb_array_elements(v_status) x where x ->> 'profile_id' = v_staff::text;
  assert v_row is not null, 'C: staff listed';
  assert (v_row -> 'results' -> 'hub_origin' ->> 'passed')::boolean, 'C: latest is pass';
  assert v_row -> 'roles' ? 'hub_staff', 'C: role';
  assert exists (select 1 from jsonb_array_elements(v_status) x where x ->> 'profile_id' = v_fin::text), 'C: finance listed';

  -- D. person sees own rows only; audit written
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.staff_training) = 2, 'D: own rows';
  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.staff_training) = 0, 'D: others hidden';
  execute 'reset role';
  assert (select count(*) from public.audit_log where action = 'staff.training_check' and entity_id = v_staff::text) = 2, 'D: audit';

  raise exception 'ALL_TESTS_PASSED';
end $$;
