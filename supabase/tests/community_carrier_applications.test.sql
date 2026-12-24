-- T-300 slice 1: a traveller applies to carry parcels between cities; an admin approves or rejects.
-- Checks: not signed in, bad input, double tap, phone used by someone else, nobody reads the table
-- directly, only admins review, never their own, reject needs a reason, re-apply after rejection,
-- approval grants the community_carrier role at the start city's hub.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); ap uuid := gen_random_uuid(); ap2 uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  isb uuid; dest uuid; r jsonb; x jsonb; failed boolean; app uuid; n int;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into dest from public.cities where id <> isb and country_code = 'PK' order by name limit 1;
  insert into auth.users (id, email) select u, 'cc' || i || '@example.test' from unnest(array[adm, ap, ap2, other]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Carrier ' || i from unnest(array[adm, ap, ap2, other]) with ordinality t(u, i) on conflict (id) do nothing;
  update public.profiles set phone = '+923009998871' where id = other;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  execute 'set local role authenticated';

  -- A. not signed in
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed', '+923001110001', isb, dest, '{1,5}', 'bus', '1234');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: anon refused';

  -- B. bad input: same city both ends, no days, bad mode, bad CNIC digits
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.my_community_carrier_application() is null, 'B: nothing before applying';
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, isb, '{1}', 'bus', '1234');
  exception when check_violation then failed := sqlerrm = 'ROUTE_REQUIRED'; end;
  assert failed, 'B: same city refused';
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{}', 'bus', '1234');
  exception when check_violation then failed := sqlerrm = 'DAYS_REQUIRED'; end;
  assert failed, 'B: no days refused';
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{9}', 'bus', '1234');
  exception when check_violation then failed := sqlerrm = 'DAYS_REQUIRED'; end;
  assert failed, 'B: day 9 refused';
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{1}', 'rocket', '1234');
  exception when check_violation then failed := sqlerrm = 'BAD_MODE'; end;
  assert failed, 'B: bad mode refused';
  failed := false;
  begin perform public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{1}', 'bus', '12a4');
  exception when check_violation then failed := sqlerrm = 'CNIC_REQUIRED'; end;
  assert failed, 'B: bad CNIC refused';

  -- C. apply; double tap = same application; days sorted and de-duplicated
  r := public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{5,1,5}', 'bus', '1234');
  x := public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{5,1}', 'bus', '1234');
  assert (r ->> 'repeat')::boolean = false and (x ->> 'repeat')::boolean, 'C: double tap';
  x := public.my_community_carrier_application();
  assert x ->> 'status' = 'PENDING' and x ->> 'from_city' = 'Islamabad' and x -> 'days' = '[1, 5]'::jsonb,
    'C: pending, Islamabad, Mon+Fri ' || x::text;

  -- D. phone already used by someone else; nobody reads the table directly; applicant cannot review
  perform set_config('request.jwt.claims', json_build_object('sub', ap2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.apply_as_community_carrier('Sana', '+923009998871', isb, dest, '{2}', 'van', '5678');
  exception when check_violation then failed := sqlerrm = 'PHONE_IN_USE'; end;
  assert failed, 'D: phone in use';
  failed := false;
  begin perform count(*) from public.community_carrier_applications;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: table not readable directly';
  failed := false;
  begin perform public.community_carrier_review_queue();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: non-admin cannot see queue';

  -- E. admin rejects without a reason (refused), then with a reason; applicant sees it and re-applies
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  x := public.community_carrier_review_queue();
  select (e ->> 'id')::uuid into app from jsonb_array_elements(x) e where e ->> 'cnic_last4' = '1234';
  assert app is not null, 'E: in queue';
  failed := false;
  begin perform public.review_community_carrier(app, false, 'no');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'E: reason required';
  perform public.review_community_carrier(app, false, 'CNIC digits do not match');
  failed := false;
  begin perform public.review_community_carrier(app, true);
  exception when check_violation then failed := sqlerrm = 'NOT_PENDING'; end;
  assert failed, 'E: decided once';
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  x := public.my_community_carrier_application();
  assert x ->> 'status' = 'REJECTED' and x ->> 'reason' = 'CNIC digits do not match', 'E: sees reason';
  r := public.apply_as_community_carrier('Ahmed Ali', '+923001110001', isb, dest, '{3}', 'train', '4321');
  assert r ->> 'status' = 'PENDING' and (r ->> 'repeat')::boolean = false, 'E: re-apply ' || r::text;

  -- F. admin approves: role granted at the Islamabad hub; an admin cannot review their own application
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.review_community_carrier(app, true);
  assert r ->> 'status' = 'APPROVED', 'F: approved';
  execute 'reset role';
  select count(*) into n from public.role_assignments ra
  where ra.profile_id = ap and ra.role = 'community_carrier' and ra.revoked_at is null
    and ra.node_id = private.delivery_node_for_city(isb);
  assert n = 1, 'F: role at Islamabad hub';
  insert into public.community_carrier_applications (profile_id, home_node_id, from_city_id, to_city_id, travel_days, travel_mode, cnic_last4)
  values (adm, private.delivery_node_for_city(isb), isb, dest, '{1}', 'car', '9999') returning id into app;
  execute 'set local role authenticated';
  failed := false;
  begin perform public.review_community_carrier(app, true);
  exception when insufficient_privilege then failed := sqlerrm = 'OWN_APPLICATION'; end;
  assert failed, 'F: never own application';

  raise exception 'ALL_TESTS_PASSED';
end $$;
