-- T-137 blind count and day close. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_st uuid := gen_random_uuid(); u_mgr uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; a1 text; a2 text; a3 text; cid uuid; n int; res jsonb; failed boolean;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_st, 'st-c@example.test'), (u_mgr, 'mgr-c@example.test'),
    (u_out, 'out-c@example.test');
  insert into public.profiles (id, full_name) values (u_st, 'Staff'), (u_mgr, 'Manager'), (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values (u_st, 'hub_staff', isb), (u_mgr, 'hub_manager', isb);
  insert into public.sellers (business_name, status) values ('Count Shop', 'active') returning id into s_id;
  for i in 1..3 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
        destination_node_id, receiver_name, receiver_phone, receiver_address, receiver_city_id,
        weight_grams, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Buyer ' || i, '+92300765430' || i,
        'House ' || i || ', F-7', city, 500, 13500);
  end loop;
  select awb into a1 from public.parcels where seller_id = s_id order by awb limit 1;
  select awb into a2 from public.parcels where seller_id = s_id order by awb offset 1 limit 1;
  select awb into a3 from public.parcels where seller_id = s_id order by awb offset 2 limit 1;
  update public.parcels set state = 'CONFIRMED' where seller_id = s_id;
  update public.parcels set state = 'PICKED' where seller_id = s_id;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where seller_id = s_id;
  -- other parcels already at the hub would also be expected; keep the test exact
  update public.parcels set current_node_id = null
  where current_node_id = isb and seller_id <> s_id and state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'RTO_INITIATED');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.start_stock_count(isb); exception when insufficient_privilege then failed := true; end;
  assert failed, 'outsider cannot count';

  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  cid := public.start_stock_count(isb);
  assert public.start_stock_count(isb) = cid, 'same count reopened the same day';
  n := public.scan_stock(cid, a1);
  n := public.scan_stock(cid, lower(a1));
  assert n = 1, 'duplicate scan counted once';
  n := public.scan_stock(cid, a2);
  n := public.scan_stock(cid, 'REPK9999999999');
  assert n = 3, 'blind: returns only own scan total';
  assert not exists (select 1 from public.stock_counts where id = cid), 'open count is not readable (blind)';

  failed := false;
  begin perform public.close_stock_count(cid, 'Done'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only the hub manager closes the day';

  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.close_stock_count(cid, null); exception when check_violation then failed := true; end;
  assert failed, 'difference needs a note';
  res := public.close_stock_count(cid, 'One parcel not found, one unknown label; checking CCTV');
  assert (res ->> 'expected')::int = 3 and (res ->> 'counted')::int = 3, 'totals';
  assert res -> 'missing' = to_jsonb(array[a3]) and res -> 'extra' = '["REPK9999999999"]'::jsonb, 'missing and extra';
  assert exists (select 1 from public.stock_counts where id = cid and status = 'CLOSED'), 'closed count readable';

  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.scan_stock(cid, a3); exception when check_violation then failed := true; end;
  assert failed, 'no scans after close';
  failed := false;
  begin perform public.start_stock_count(isb); exception when check_violation then failed := true; end;
  assert failed, 'day already closed';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
