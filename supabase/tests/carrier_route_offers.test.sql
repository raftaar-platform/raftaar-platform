-- T-300 slice 2: community carrier route offers with tamper bags (no payout).
-- Checks: only origin hub staff post; date, weight and bag rules; bag numbers unique; carriers only
-- see offers on their route; first come wins; handover needs every bag; receipt with a missing bag
-- opens an incident; parcels are not touched. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  st_a uuid := gen_random_uuid(); st_b uuid := gen_random_uuid(); car uuid := gen_random_uuid();
  car2 uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  a uuid; b uuid; a_city uuid; b_city uuid; x jsonb; off uuid; off2 uuid; failed boolean; n int;
  parcels_before bigint; today date;
begin
  select id, city_id into a, a_city from public.nodes where code = 'ISB-HUB-01';
  select id, city_id into b, b_city from public.nodes where code = 'RWP-HUB-01';
  assert private.delivery_node_for_city(a_city) = a and private.delivery_node_for_city(b_city) = b, 'setup: hubs';
  insert into auth.users (id, email) select u, 'ro' || i || '@example.test'
    from unnest(array[st_a, st_b, car, car2, stranger]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Ahmed ' || i
    from unnest(array[st_a, st_b, car, car2, stranger]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role, node_id) values
    (st_a, 'hub_staff', a), (st_b, 'hub_staff', b), (car, 'community_carrier', a), (car2, 'community_carrier', b);
  insert into public.community_carrier_applications
    (profile_id, home_node_id, from_city_id, to_city_id, travel_days, travel_mode, cnic_last4, status)
  values (car, a, a_city, b_city, '{1,2,3,4,5,6,7}', 'bus', '1234', 'APPROVED'),
         (car2, b, b_city, a_city, '{1}', 'van', '5678', 'APPROVED');
  select count(*) into parcels_before from public.parcel_events;
  today := private.pk_today();
  execute 'set local role authenticated';

  -- A. destination staff, carriers and strangers cannot post; tables are not readable directly
  perform set_config('request.jwt.claims', json_build_object('sub', st_b, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.create_route_offer(a, b, today, 10, '{TB-0001}');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: other hub cannot post';
  failed := false;
  begin perform count(*) from public.carrier_route_offers;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: table not readable';

  -- B. bad input
  perform set_config('request.jwt.claims', json_build_object('sub', st_a, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.create_route_offer(a, a, today, 10, '{TB-0001}');
  exception when check_violation then failed := sqlerrm = 'BAD_DESTINATION'; end;
  assert failed, 'B: same hub';
  failed := false;
  begin perform public.create_route_offer(a, b, today + 15, 10, '{TB-0001}');
  exception when check_violation then failed := sqlerrm = 'BAD_DATE'; end;
  assert failed, 'B: too far ahead';
  failed := false;
  begin perform public.create_route_offer(a, b, today, 30, '{TB-0001}');
  exception when check_violation then failed := sqlerrm = 'BAD_WEIGHT'; end;
  assert failed, 'B: too heavy';
  failed := false;
  begin perform public.create_route_offer(a, b, today, 10, '{TB-0001,tb-0001}');
  exception when check_violation then failed := sqlerrm = 'BAD_BAGS'; end;
  assert failed, 'B: duplicate bag';
  failed := false;
  begin perform public.create_route_offer(a, b, today, 10, '{}');
  exception when check_violation then failed := sqlerrm = 'BAD_BAGS'; end;
  assert failed, 'B: no bags';

  -- C. post two offers; a bag number cannot be reused
  x := public.create_route_offer(a, b, today + 1, 12.5, '{tb-0001,TB-0002}');
  off := (x ->> 'id')::uuid;
  assert x ->> 'code' like 'RO-ISB-%' and (x ->> 'bags')::int = 2, 'C: offer ' || x::text;
  failed := false;
  begin perform public.create_route_offer(a, b, today, 10, '{TB-0002}');
  exception when unique_violation then failed := sqlerrm = 'BAG_USED'; end;
  assert failed, 'C: bag reused';
  off2 := (public.create_route_offer(a, b, today, 5, '{TB-0003}') ->> 'id')::uuid;

  -- D. a stranger is not a carrier; carrier sees both open offers on their route
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.carrier_route_offers_for_me();
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: stranger refused';
  perform set_config('request.jwt.claims', json_build_object('sub', car, 'role', 'authenticated')::text, true);
  x := public.carrier_route_offers_for_me();
  assert jsonb_array_length(x -> 'open') = 2 and jsonb_array_length(x -> 'mine') = 0, 'D: two open ' || x::text;

  -- E. first come wins; the second carrier (reverse route) is too late; handover before accept refused
  x := public.accept_route_offer(off);
  assert x ->> 'status' = 'ACCEPTED' and not (x ->> 'repeat')::boolean, 'E: accepted';
  assert (public.accept_route_offer(off) ->> 'repeat')::boolean, 'E: double tap';
  perform set_config('request.jwt.claims', json_build_object('sub', car2, 'role', 'authenticated')::text, true);
  assert jsonb_array_length(public.carrier_route_offers_for_me() -> 'open') = 1, 'E: car2 sees only the other';
  failed := false;
  begin perform public.accept_route_offer(off);
  exception when check_violation then failed := sqlerrm = 'TAKEN'; end;
  assert failed, 'E: taken';
  perform set_config('request.jwt.claims', json_build_object('sub', st_a, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.record_route_offer_handover(off2, '{TB-0003}');
  exception when check_violation then failed := sqlerrm = 'WRONG_STATUS'; end;
  assert failed, 'E: handover needs a carrier';

  -- F. handover with a missing bag leaves nothing; full scan hands over; carrier sees the bags
  x := public.record_route_offer_handover(off, '{TB-0001}');
  assert not (x ->> 'ok')::boolean and x -> 'missing' = '["TB-0002"]'::jsonb, 'F: missing ' || x::text;
  x := public.record_route_offer_handover(off, '{tb-0002, TB-0001}');
  assert (x ->> 'ok')::boolean, 'F: handed over';
  failed := false;
  begin perform public.cancel_route_offer(off);
  exception when check_violation then failed := sqlerrm = 'WRONG_STATUS'; end;
  assert failed, 'F: cannot cancel after handover';
  perform set_config('request.jwt.claims', json_build_object('sub', car, 'role', 'authenticated')::text, true);
  x := public.carrier_route_offers_for_me();
  assert x -> 'mine' -> 0 ->> 'status' = 'HANDED_OVER' and x -> 'mine' -> 0 -> 'bags' = '["TB-0001", "TB-0002"]'::jsonb,
    'F: carrier sees trip ' || x::text;

  -- G. origin staff cannot receive; destination receives one bag -> incident, offer closed
  perform set_config('request.jwt.claims', json_build_object('sub', st_a, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.record_route_offer_receipt(off, '{TB-0001}');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'G: only destination receives';
  perform set_config('request.jwt.claims', json_build_object('sub', st_b, 'role', 'authenticated')::text, true);
  x := public.record_route_offer_receipt(off, '{TB-0001, TB-9999}');
  assert not (x ->> 'ok')::boolean and x -> 'missing' = '["TB-0002"]'::jsonb and x -> 'extra' = '["TB-9999"]'::jsonb
    and x ->> 'incident' is not null, 'G: incident ' || x::text;
  x := public.hub_route_offers(b);
  select count(*) into n from jsonb_array_elements(x) e where e ->> 'status' = 'RECEIVED' and not (e ->> 'all_bags_received')::boolean;
  assert n = 1, 'G: destination sees received with missing bag';

  -- H. origin cancels the other offer; parcels untouched
  perform set_config('request.jwt.claims', json_build_object('sub', st_a, 'role', 'authenticated')::text, true);
  assert public.cancel_route_offer(off2) ->> 'status' = 'CANCELLED', 'H: cancelled';
  execute 'reset role';
  select count(*) into n from public.incidents where node_id = b and kind = 'LOST' and description like '%' || 'TB-0002' || '%';
  assert n = 1, 'H: incident row';
  assert (select count(*) from public.parcel_events) = parcels_before, 'H: no parcel events';

  raise exception 'ALL_TESTS_PASSED';
end $$;
