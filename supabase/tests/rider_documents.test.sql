-- T-073 rider document verification. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_r uuid := gen_random_uuid(); u_r2 uuid := gen_random_uuid(); u_mgr uuid := gen_random_uuid();
  u_staff uuid := gen_random_uuid();
  isb uuid; d public.rider_documents%rowtype; selfie uuid; lic uuid; cnic uuid; n int; failed boolean; k text;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'rd' || i || '@example.test' from unnest(array[u_r, u_r2, u_mgr, u_staff]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Doc Person ' || i from unnest(array[u_r, u_r2, u_mgr, u_staff]) with ordinality t(u, i);
  insert into public.riders (profile_id, home_node_id, kind, vehicle) values
    (u_r, isb, 'gig', 'motorcycle'), (u_r2, isb, 'gig', 'bicycle');
  insert into public.role_assignments (profile_id, role, node_id) values (u_mgr, 'hub_manager', isb), (u_staff, 'hub_staff', isb);

  -- no documents, no activation (even straight in the database)
  failed := false;
  begin update public.riders set active = true where profile_id = u_r; exception when check_violation then failed := true; end;
  assert failed, 'a rider without documents cannot be activated';
  failed := false;
  begin insert into public.riders (profile_id, home_node_id, kind, active) values (u_staff, isb, 'gig', true);
  exception when check_violation then failed := true; end;
  assert failed, 'a rider cannot be created already active';

  execute 'set local role authenticated';

  -- rider submits documents
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.submit_rider_document('cnic_front', u_r || '/cnic-front.jpg', '1234');
  exception when check_violation then failed := true; end;
  assert failed, 'CNIC needs an expiry date';
  failed := false;
  begin perform public.submit_rider_document('driving_licence', u_r || '/lic.jpg', 'AB12', current_date - 1);
  exception when check_violation then failed := true; end;
  assert failed, 'an already expired licence is refused';
  failed := false;
  begin perform public.submit_rider_document('selfie', u_r2 || '/selfie.jpg');
  exception when check_violation then failed := true; end;
  assert failed, 'files must sit in the rider''s own folder';

  select id into cnic from public.submit_rider_document('cnic_front', u_r || '/cnic-front.jpg', '1234', current_date + 365);
  perform public.submit_rider_document('cnic_back', u_r || '/cnic-back.jpg');
  select id into selfie from public.submit_rider_document('selfie', u_r || '/selfie.jpg');
  select id into lic from public.submit_rider_document('driving_licence', u_r || '/lic.jpg', 'ab12', current_date + 20);
  perform public.submit_rider_document('vehicle_registration', u_r || '/reg.jpg', '7788');
  select count(*) into n from public.rider_documents where status = 'PENDING';
  assert n = 5, 'rider sees own five pending documents';
  assert (select number_last4 from public.rider_documents where id = lic) = 'AB12', 'last 4 stored upper-case';

  failed := false;
  begin perform public.review_rider_document(selfie, true); exception when insufficient_privilege then failed := true; end;
  assert failed, 'a rider cannot approve their own document';
  failed := false;
  begin perform public.set_rider_active(u_r, true); exception when insufficient_privilege then failed := true; end;
  assert failed, 'a rider cannot activate themselves';

  -- other people cannot see the documents
  perform set_config('request.jwt.claims', json_build_object('sub', u_r2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.rider_documents;
  assert n = 0, 'another rider cannot see these documents';
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.rider_documents;
  assert n = 0, 'hub staff (not manager) cannot see identity documents';
  failed := false;
  begin perform public.review_rider_document(selfie, true); exception when insufficient_privilege then failed := true; end;
  assert failed, 'hub staff cannot review';

  -- hub manager reviews
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.rider_documents;
  assert n = 5, 'hub manager sees the rider''s documents';
  failed := false;
  begin perform public.review_rider_document(selfie, false, 'no'); exception when check_violation then failed := true; end;
  assert failed, 'a rejection needs a real reason';
  perform public.review_rider_document(selfie, false, 'Face not clear, please retake');
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.notifications where recipient_id = u_r and template = 'rider_doc_reviewed';
  assert n = 1, 'rider is told about the rejection';
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  for d in select * from public.rider_documents where rider_id = u_r and status = 'PENDING' loop
    perform public.review_rider_document(d.id, true);
  end loop;
  failed := false;
  begin perform public.set_rider_active(u_r, true); exception when check_violation then failed := true; end;
  assert failed, 'still blocked while the selfie is rejected';
  failed := false;
  begin perform public.review_rider_document(selfie, true); exception when check_violation then failed := true; end;
  assert failed, 'a reviewed document cannot be reviewed again';

  -- rider retakes the selfie, manager approves, rider goes live
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select id into selfie from public.submit_rider_document('selfie', u_r || '/selfie-2.jpg');
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_rider_document(selfie, true);
  perform public.set_rider_active(u_r, true);
  assert (select active from public.riders where profile_id = u_r), 'rider active once every document is verified';

  -- a renewal waits for review while the old licence keeps the rider working
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.submit_rider_document('driving_licence', u_r || '/lic-new.jpg', 'AB12', current_date + 1800);
  perform public.submit_rider_document('driving_licence', u_r || '/lic-new2.jpg', 'AB12', current_date + 1800);
  select count(*) into n from public.rider_documents where kind = 'driving_licence' and status = 'PENDING';
  assert n = 1, 'a second upload replaces the first pending one';
  assert (select active from public.riders where profile_id = u_r), 'old verified licence keeps the rider active';

  execute 'reset role';

  -- daily job: reminder 30 days out, sent once
  perform private.rider_documents_daily();
  perform private.rider_documents_daily();
  select count(*) into n from public.notifications
  where recipient_id = u_r and template = 'rider_doc_expiring' and dedupe_key = 'rider_doc_expiring:' || lic || ':30';
  assert n = 1, 'one 30-day reminder for the licence, not repeated';

  -- daily job: expired CNIC pauses the rider
  update public.rider_documents set expires_on = current_date - 1 where id = cnic;
  perform private.rider_documents_daily();
  assert (select status from public.rider_documents where id = cnic) = 'EXPIRED', 'CNIC marked expired';
  assert not (select active from public.riders where profile_id = u_r), 'rider paused when a document expires';
  select count(*) into n from public.audit_log where entity_id = u_r::text and action = 'rider_paused';
  assert n = 1, 'pause is audited';
  select count(*) into n from public.notifications where recipient_id = u_r and template = 'rider_paused_documents';
  assert n = 1, 'rider is told why they were paused';
  select count(*) into n from public.audit_log
  where action in ('rider_doc_submitted', 'rider_doc_verified', 'rider_doc_rejected', 'rider_activated')
    and (entity_id = u_r::text or entity_id in (select id::text from public.rider_documents where rider_id = u_r));
  assert n >= 14, 'every step is in the audit trail: ' || n;

  -- requirements, storage and privileges
  foreach k in array array['on_foot', 'bicycle', 'public_transport'] loop
    assert array_length(private.required_rider_docs(k), 1) = 3, k || ' needs 3 documents';
  end loop;
  assert array_length(private.required_rider_docs('van'), 1) = 5, 'van needs 5 documents';
  assert not (select public from storage.buckets where id = 'rider-docs'), 'document bucket is private';
  select count(*) into n from pg_policies where schemaname = 'storage' and policyname in ('rider_docs_upload', 'rider_docs_read');
  assert n = 2, 'storage policies in place';
  assert not has_function_privilege('anon', 'public.submit_rider_document(public.rider_doc_kind, text, text, date)', 'execute'),
    'anon cannot submit documents';
  assert not has_table_privilege('authenticated', 'public.rider_documents', 'insert'), 'no direct inserts';

  raise exception 'ALL_TESTS_PASSED';
end $$;
