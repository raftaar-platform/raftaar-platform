-- T-146 (FL-26): incident queue and audit search. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); hm uuid := gen_random_uuid(); st uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  isb uuid; rwp uuid; inc public.incidents; q jsonb; failed boolean;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into rwp from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email) values (adm, 'iq1@example.test'), (hm, 'iq2@example.test'), (st, 'iq3@example.test'), (other, 'iq4@example.test');
  insert into public.profiles (id, full_name, email) values (adm, 'IQ Admin', 'iq1@example.test'), (hm, 'IQ Manager', 'iq2@example.test'),
    (st, 'IQ Staff', 'iq3@example.test'), (other, 'IQ Other', 'iq4@example.test')
    on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hm, 'hub_manager', isb), (st, 'hub_staff', isb), (other, 'hub_manager', rwp);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  inc := public.report_incident('THEFT', 4::smallint, 'Two parcels missing from the sorting shelf', isb);
  -- A. due in 2 hours; admins emailed
  assert inc.due_at = inc.created_at + interval '2 hours', 'A: critical due in 2 h';
  execute 'reset role';
  assert exists (select 1 from public.notifications where template = 'incident_critical' and recipient_id = adm), 'A: admin alerted';
  execute 'set local role authenticated';

  -- B. staff can see but not work it; manager of another hub cannot; own manager can
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.incident_queue();
  assert (q -> 0 ->> 'id')::uuid = inc.id and not (q -> 0 ->> 'can_work')::boolean, 'B: staff sees, cannot work';
  failed := false;
  begin perform public.take_incident(inc.id); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: staff cannot take';
  assert public.add_incident_note(inc.id, 'Shelf camera checked') = 'ok', 'B: reporter can add a note';
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.close_incident(inc.id, 'Not mine to close'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: other hub refused';
  assert jsonb_array_length(public.incident_queue()) = 0, 'B: other hub sees nothing';
  perform set_config('request.jwt.claims', json_build_object('sub', hm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.take_incident(inc.id) = 'ok', 'B: manager takes';
  assert public.close_incident(inc.id, 'ok') = 'note', 'B: closing note needed';
  assert public.close_incident(inc.id, 'Found in the wrong crate, returned to shelf') = 'ok', 'B: closed';
  assert public.close_incident(inc.id, 'Again closing it') = 'closed', 'B: once';
  q := public.incident_queue();
  assert q -> 0 ->> 'status' = 'CLOSED' and jsonb_array_length(q -> 0 -> 'notes') = 1, 'B: closed with notes';

  -- C. audit search is admin only and finds the close
  failed := false;
  begin perform public.audit_search(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'C: manager cannot search audit';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.audit_search('incident', inc.id::text);
  assert jsonb_array_length(q) = 2 and q -> 0 ->> 'action' = 'incident_closed', 'C: audit trail ' || q::text;
  assert jsonb_array_length(public.audit_search(null, null, 'incident_', 'iq2@example.test')) = 2, 'C: by actor email';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
