-- T-126: anyone can apply to ride. Real-user checks: not signed in, double tap, phone used by
-- someone else, bad vehicle, then documents -> admin review -> active (existing T-073 gate).
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); ap uuid := gen_random_uuid(); ap2 uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  isb uuid; r jsonb; x jsonb; failed boolean; k public.rider_doc_kind; doc public.rider_documents;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'ra' || i || '@example.test' from unnest(array[a1, ap, ap2, other]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Ride ' || i from unnest(array[a1, ap, ap2, other]) with ordinality t(u, i) on conflict (id) do nothing;
  update public.profiles set phone = '+923009998877' where id = other;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin');
  execute 'set local role authenticated';

  -- A. not signed in
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.apply_as_rider('Bilal', '+923001112233', isb, 'motorcycle');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: anon refused';

  -- B. apply: inactive gig rider, profile name and phone saved; double tap = same application
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.my_rider_application() is null, 'B: nothing before applying';
  r := public.apply_as_rider('Bilal Ahmed', '+923001112233', isb, 'motorcycle');
  x := public.apply_as_rider('Bilal Ahmed', '+923001112233', isb, 'motorcycle');
  assert (r ->> 'repeat')::boolean = false and (x ->> 'repeat')::boolean, 'B: double tap';
  x := public.my_rider_application();
  assert (x ->> 'active')::boolean = false and x ->> 'city' = 'Islamabad', 'B: inactive in Islamabad ' || x::text;
  assert jsonb_array_length(x -> 'documents') = 5, 'B: motorcycle needs 5 documents';

  -- C. phone already used by someone else; bad vehicle
  perform set_config('request.jwt.claims', json_build_object('sub', ap2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.apply_as_rider('Sana', '+923009998877', isb, 'bicycle');
  exception when check_violation then failed := sqlerrm = 'PHONE_IN_USE'; end;
  assert failed, 'C: phone in use';
  failed := false;
  begin perform public.apply_as_rider('Sana', '+923004445566', isb, 'rocket');
  exception when check_violation then failed := sqlerrm = 'BAD_VEHICLE'; end;
  assert failed, 'C: bad vehicle';
  failed := false;
  begin perform public.apply_as_rider('Sana', '03004445566', isb, 'bicycle');
  exception when check_violation then failed := sqlerrm = 'PHONE_REQUIRED'; end;
  assert failed, 'C: phone format';

  -- D. documents -> cannot activate before all verified -> admin verifies -> active
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  foreach k in array array['cnic_front', 'cnic_back', 'selfie', 'driving_licence', 'vehicle_registration']::public.rider_doc_kind[] loop
    perform public.submit_rider_document(k, ap::text || '/' || k::text || '.jpg', null,
      case when k in ('cnic_front', 'cnic_back', 'driving_licence') then current_date + 365 end);
  end loop;
  assert (select bool_and(e ->> 'status' = 'PENDING') from jsonb_array_elements(public.my_rider_application() -> 'documents') e), 'D: all pending';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.set_rider_active(ap, true);
  exception when others then failed := true; end;
  assert failed, 'D: cannot activate with pending documents';
  for doc in select * from public.rider_documents where rider_id = ap and status = 'PENDING' loop
    perform public.review_rider_document(doc.id, true);
  end loop;
  perform public.set_rider_active(ap, true);
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (public.my_rider_application() ->> 'active')::boolean, 'D: active after review';

  raise exception 'ALL_TESTS_PASSED';
end $$;

