-- T-577 slice 1: a nearby resident applies to deliver on foot; an admin approves or rejects.
-- Checks: not signed in, bad input (radius, hours, pin, days, CNIC), double tap, phone used by
-- someone else, nobody reads the table directly, only admins review, never their own, reject
-- needs a reason, re-apply after rejection, approval grants the walker role at the city's hub.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); ap uuid := gen_random_uuid(); ap2 uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  isb uuid; r jsonb; x jsonb; failed boolean; app uuid; n int;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'wk' || i || '@example.test' from unnest(array[adm, ap, ap2, other]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Walker ' || i from unnest(array[adm, ap, ap2, other]) with ordinality t(u, i) on conflict (id) do nothing;
  update public.profiles set phone = '+923009998872' where id = other;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  execute 'set local role authenticated';

  -- A. not signed in
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.apply_as_walker('Ahmed', '+923001110011', isb, 'G-9 Markaz', null, null, 1000, '{1,2}', 9::smallint, 18::smallint, '1234');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: anon refused';

  -- B. bad input
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.my_walker_application() is null, 'B: nothing before applying';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', null, null, 5000, '{1}', 9::smallint, 18::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'BAD_RADIUS'; end;
  assert failed, 'B: 5 km radius refused';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', null, null, 1000, '{1}', 18::smallint, 9::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'BAD_HOURS'; end;
  assert failed, 'B: hours backwards refused';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', 33.69, null, 1000, '{1}', 9::smallint, 18::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'BAD_PIN'; end;
  assert failed, 'B: half a pin refused';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', 51.5, -0.1, 1000, '{1}', 9::smallint, 18::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'BAD_PIN'; end;
  assert failed, 'B: pin outside Pakistan refused';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', null, null, 1000, '{}', 9::smallint, 18::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'DAYS_REQUIRED'; end;
  assert failed, 'B: no days refused';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'x', null, null, 1000, '{1}', 9::smallint, 18::smallint, '1234');
  exception when check_violation then failed := sqlerrm = 'AREA_REQUIRED'; end;
  assert failed, 'B: area required';
  failed := false;
  begin perform public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', null, null, 1000, '{1}', 9::smallint, 18::smallint, '12a4');
  exception when check_violation then failed := sqlerrm = 'CNIC_REQUIRED'; end;
  assert failed, 'B: bad CNIC refused';

  -- C. apply with a pin; double tap = same application; days sorted; pin rounded, never echoed
  r := public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', 33.687912, 73.031456, 1500, '{6,1,6}', 9::smallint, 21::smallint, '1234');
  x := public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9 Markaz', null, null, 1500, '{1}', 9::smallint, 21::smallint, '1234');
  assert (r ->> 'repeat')::boolean = false and (x ->> 'repeat')::boolean, 'C: double tap';
  x := public.my_walker_application();
  assert x ->> 'status' = 'PENDING' and x ->> 'city' = 'Islamabad' and x -> 'days' = '[1, 6]'::jsonb
    and (x ->> 'radius_m')::int = 1500 and (x ->> 'pinned')::boolean and not (x ? 'home_lat'),
    'C: pending ' || x::text;

  -- D. phone in use; table not readable; applicant cannot see the queue
  perform set_config('request.jwt.claims', json_build_object('sub', ap2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.apply_as_walker('Sana', '+923009998872', isb, 'F-10', null, null, 1000, '{2}', 10::smallint, 16::smallint, '5678');
  exception when check_violation then failed := sqlerrm = 'PHONE_IN_USE'; end;
  assert failed, 'D: phone in use';
  failed := false;
  begin perform count(*) from public.walker_applications;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: table not readable directly';
  failed := false;
  begin perform public.walker_review_queue();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: non-admin cannot see queue';

  -- E. admin rejects (reason required), applicant sees it and re-applies
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  x := public.walker_review_queue();
  select (e ->> 'id')::uuid into app from jsonb_array_elements(x) e where e ->> 'cnic_last4' = '1234';
  assert app is not null, 'E: in queue';
  assert not exists (select 1 from jsonb_array_elements(x) e where e ? 'home_lat'), 'E: pin not in queue';
  failed := false;
  begin perform public.review_walker(app, false, 'no');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'E: reason required';
  perform public.review_walker(app, false, 'Area is outside our pilot zone');
  failed := false;
  begin perform public.review_walker(app, true);
  exception when check_violation then failed := sqlerrm = 'NOT_PENDING'; end;
  assert failed, 'E: decided once';
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  x := public.my_walker_application();
  assert x ->> 'status' = 'REJECTED' and x ->> 'reason' = 'Area is outside our pilot zone', 'E: sees reason';
  r := public.apply_as_walker('Ahmed Ali', '+923001110011', isb, 'G-9/4', null, null, 1000, '{3}', 8::smallint, 12::smallint, '4321');
  assert r ->> 'status' = 'PENDING' and (r ->> 'repeat')::boolean = false, 'E: re-apply ' || r::text;

  -- F. approve: walker role at the Islamabad delivery node; never review own application
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.review_walker(app, true);
  assert r ->> 'status' = 'APPROVED', 'F: approved';
  execute 'reset role';
  select count(*) into n from public.role_assignments ra
  where ra.profile_id = ap and ra.role = 'walker' and ra.revoked_at is null
    and ra.node_id = private.delivery_node_for_city(isb);
  assert n = 1, 'F: walker role at Islamabad node';
  insert into public.walker_applications (profile_id, home_node_id, city_id, area, radius_m, work_days, from_hour, to_hour, cnic_last4)
  values (adm, private.delivery_node_for_city(isb), isb, 'Blue Area', 1000, '{1}', 9, 17, '9999') returning id into app;
  execute 'set local role authenticated';
  failed := false;
  begin perform public.review_walker(app, true);
  exception when insufficient_privilege then failed := sqlerrm = 'OWN_APPLICATION'; end;
  assert failed, 'F: never own application';

  raise exception 'ALL_TESTS_PASSED';
end $$;
