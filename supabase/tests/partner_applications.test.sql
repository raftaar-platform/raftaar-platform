-- T-127 / T-128: outlet and hub partners apply online; admin approval creates the node + role.
-- Real-user checks: anon, double tap, hub without space, non-admin review, reject needs a reason,
-- bad / taken / too-early node code, double approve. Always rolls back; success = ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); shop uuid := gen_random_uuid(); hubp uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  isb uuid; r jsonb; x jsonb; failed boolean; app_o uuid; app_h uuid; n public.nodes;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'pa' || i || '@example.test' from unnest(array[a1, shop, hubp, other]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Partner ' || i from unnest(array[a1, shop, hubp, other]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin');
  execute 'set local role authenticated';

  -- A. not signed in
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234567', isb, 'Shop 4, Main Road, G-9 Markaz', '1234');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: anon refused';

  -- B. outlet application + double tap
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234567', isb, 'Shop 4, Main Road, G-9 Markaz', '1234');
  x := public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234567', isb, 'Shop 4, Main Road, G-9 Markaz', '1234');
  assert r ->> 'ref' like 'RXA-%' and x ->> 'ref' = r ->> 'ref' and (x ->> 'repeat')::boolean, 'B: one application';
  assert jsonb_array_length(public.my_partner_applications()) = 1, 'B: applicant sees it';
  failed := false;
  begin perform public.partner_application_queue();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: applicant cannot read the queue';

  -- C. hub needs space and staff; bad CNIC digits
  perform set_config('request.jwt.claims', json_build_object('sub', hubp, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.apply_as_partner('hub', 'Sana Logistics', 'Sana', '+923111234567', isb, 'Plot 7, Industrial Area I-9', '5678');
  exception when check_violation then failed := sqlerrm = 'SPACE_REQUIRED'; end;
  assert failed, 'C: hub needs space';
  failed := false;
  begin perform public.apply_as_partner('hub', 'Sana Logistics', 'Sana', '+923111234567', isb, 'Plot 7, Industrial Area I-9', '56a8', 2000, 6);
  exception when check_violation then failed := sqlerrm = 'CNIC_REQUIRED'; end;
  assert failed, 'C: CNIC last 4 digits';
  perform public.apply_as_partner('hub', 'Sana Logistics', 'Sana', '+923111234567', isb, 'Plot 7, Industrial Area I-9', '5678', 2000, 6);

  -- D. someone who is not an admin cannot review
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'reset role';
  select id into app_o from public.partner_applications where applicant_id = shop;
  select id into app_h from public.partner_applications where applicant_id = hubp;
  execute 'set local role authenticated';
  failed := false;
  begin perform public.review_partner_application(app_o, true, 'ISB-OUT-07');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: non-admin refused';

  -- E. admin: reject needs a reason; bad code; taken code; hub code before the existing hub
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert jsonb_array_length(public.partner_application_queue()) >= 2, 'E: admin sees the queue';
  failed := false;
  begin perform public.review_partner_application(app_o, false, null, 'no');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'E: reason required';
  failed := false;
  begin perform public.review_partner_application(app_o, true, 'isb outlet');
  exception when check_violation then failed := sqlerrm = 'BAD_NODE_CODE'; end;
  assert failed, 'E: bad code';
  failed := false;
  begin perform public.review_partner_application(app_o, true, 'ISB-HUB-01');
  exception when check_violation then failed := sqlerrm = 'NODE_CODE_TAKEN'; end;
  assert failed, 'E: taken code';
  failed := false;
  begin perform public.review_partner_application(app_h, true, 'ISB-HUB-00');
  exception when check_violation then failed := sqlerrm = 'CODE_MUST_BE_AFTER_EXISTING_HUB'; end;
  assert failed, 'E: new hub must not take over deliveries';

  -- F. approve outlet: franchise outlet under the city hub + counter_agent; double approve is safe
  r := public.review_partner_application(app_o, true, 'isb-out-07');
  x := public.review_partner_application(app_o, true, 'ISB-OUT-08');
  assert r ->> 'status' = 'APPROVED' and (x ->> 'repeat')::boolean, 'F: approved once';
  execute 'reset role';
  select * into n from public.nodes where code = 'ISB-OUT-07';
  assert n.type = 'franchise_outlet' and n.active and n.parent_node_id = private.delivery_node_for_city(isb), 'F: outlet node';
  assert exists (select 1 from public.role_assignments where profile_id = shop and role = 'counter_agent' and node_id = n.id), 'F: counter role';
  assert not exists (select 1 from public.nodes where code = 'ISB-OUT-08'), 'F: no second node';
  execute 'set local role authenticated';

  -- G. approve hub with a later code: deliveries still go to the original hub
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_partner_application(app_h, true, 'ISB-HUB-09');
  execute 'reset role';
  assert exists (select 1 from public.role_assignments ra join public.nodes x on x.id = ra.node_id
                 where ra.profile_id = hubp and ra.role = 'hub_staff' and x.code = 'ISB-HUB-09' and x.type = 'city_hub'), 'G: hub + role';
  assert (select code from public.nodes where id = private.delivery_node_for_city(isb)) <> 'ISB-HUB-09', 'G: deliveries unchanged';
  execute 'set local role authenticated';

  -- H. rejected applicant sees the reason and may apply again
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.apply_as_partner('outlet', 'Bilal Store', 'Bilal', '+923221234567', isb, 'Shop 9, Jinnah Avenue, Blue Area', '4321');
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'reset role';
  select id into app_o from public.partner_applications where applicant_id = other;
  execute 'set local role authenticated';
  perform public.review_partner_application(app_o, false, null, 'Shop is not on a main road');
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.my_partner_applications() -> 0 ->> 'reason' = 'Shop is not on a main road', 'H: reason shown';
  x := public.apply_as_partner('outlet', 'Bilal Store', 'Bilal', '+923221234567', isb, 'Shop 2, Main Boulevard, F-10 Markaz', '4321');
  assert (x ->> 'repeat')::boolean = false, 'H: can apply again';

  raise exception 'ALL_TESTS_PASSED';
end $$;
