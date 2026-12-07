-- T-126 review queue: only reviewers see applicants; the applicant and strangers see nothing.
do $$
declare
  a1 uuid := gen_random_uuid(); ap uuid := gen_random_uuid(); stranger uuid := gen_random_uuid(); isb uuid; q jsonb; k public.rider_doc_kind;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'rq' || i || '@example.test' from unnest(array[a1, ap, stranger]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'RQ ' || i from unnest(array[a1, ap, stranger]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_rider('Bilal Ahmed', '+923001112299', isb, 'bicycle');
  foreach k in array array['cnic_front', 'cnic_back', 'selfie']::public.rider_doc_kind[] loop
    perform public.submit_rider_document(k, ap::text || '/' || k::text || '.jpg', null, case when k = 'cnic_front' then current_date + 365 end);
  end loop;
  assert jsonb_array_length(public.rider_review_queue()) = 0, 'applicant cannot see the queue';
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert jsonb_array_length(public.rider_review_queue()) = 0, 'stranger sees nothing';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  q := public.rider_review_queue();
  assert exists (select 1 from jsonb_array_elements(q) e where e ->> 'rider_id' = ap::text and jsonb_array_length(e -> 'documents') = 3), 'admin sees applicant with 3 docs';
  raise exception 'ALL_TESTS_PASSED';
end $$;
