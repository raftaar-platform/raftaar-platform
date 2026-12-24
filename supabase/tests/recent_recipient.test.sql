-- T-541: saved buyers come only from the caller's own past parcels. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
-- Parcels are inserted directly (no booking RPC), so no pricing rule set is needed on a fresh DB.
do $$
declare
  u_own uuid := gen_random_uuid(); u_other uuid := gen_random_uuid(); agent uuid := gen_random_uuid();
  agent2 uuid := gen_random_uuid();
  isb uuid; rwp uuid; city uuid; city2 uuid; sa uuid; sb uuid; walk uuid; r jsonb; failed boolean;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  select id into rwp from public.nodes where id <> isb order by code limit 1;
  select id into city2 from public.cities where id <> city order by name limit 1;
  insert into auth.users (id, email) values (u_own, 'rr1@example.test'), (u_other, 'rr2@example.test'),
    (agent, 'rr3@example.test'), (agent2, 'rr4@example.test');
  insert into public.profiles (id, full_name) values (u_own, 'RR Own'), (u_other, 'RR Other'), (agent, 'RR Agent'),
    (agent2, 'RR Agent 2') on conflict (id) do nothing;
  insert into public.sellers (business_name, status) values ('RR Shop A', 'active') returning id into sa;
  insert into public.sellers (business_name, status) values ('RR Shop B', 'active') returning id into sb;
  select id into walk from public.sellers where is_walk_in and country_code = 'PK';
  insert into public.role_assignments (profile_id, role, seller_id) values (u_own, 'seller_owner', sa), (u_other, 'seller_owner', sb);
  insert into public.role_assignments (profile_id, role, node_id) values (agent, 'counter_agent', isb), (agent2, 'counter_agent', rwp);

  -- seller A: an older and a newer parcel to the same buyer; seller B: a parcel to the same buyer elsewhere
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, delivery_fee_minor, created_at)
  values ('PK', sa, 'seller_portal', 'intra_city', isb, isb, 'Ahmed Old', '+923007654301', 'Old house 1', city, 500, 13500, now() - interval '2 days'),
         ('PK', sa, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923007654301', 'House 2, Street 5', city2, 500, 13500, now() - interval '1 day'),
         ('PK', sb, 'seller_portal', 'intra_city', isb, isb, 'Other Name', '+923007654302', 'Secret address 9', city, 500, 13500, now());
  if walk is not null then
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, delivery_fee_minor)
    values ('PK', walk, 'counter', 'intra_city', isb, isb, 'Walk Buyer', '+923007654303', 'Counter street 3', city, 500, 13500);
  end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  r := public.recent_recipient('+923007654301');
  assert r ->> 'name' = 'Ahmed', 'A: newest parcel wins ' || coalesce(r::text, 'null');
  assert r ->> 'address' = 'House 2, Street 5', 'A: address';
  assert (r ->> 'city')::uuid = city2, 'A: city';
  assert public.recent_recipient('+923007654302') is null, 'B: another seller''s buyer is not shown';
  assert public.recent_recipient('03007654301') is null, 'B: only normalised phones';
  failed := false;
  begin perform public.recent_recipient('+923007654303', isb); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: sellers cannot read a counter';

  if walk is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated')::text, true);
    r := public.recent_recipient('+923007654303', isb);
    assert r ->> 'name' = 'Walk Buyer', 'C: counter sees its walk-in parcel ' || coalesce(r::text, 'null');
    assert public.recent_recipient('+923007654301', isb) is null, 'C: counter does not see seller parcels';
    perform set_config('request.jwt.claims', json_build_object('sub', agent2, 'role', 'authenticated')::text, true);
    assert public.recent_recipient('+923007654303', rwp) is null, 'C: other counter does not see it';
    failed := false;
    begin perform public.recent_recipient('+923007654303', isb); exception when insufficient_privilege then failed := true; end;
    assert failed, 'C: agent cannot use a counter they do not work at';
  end if;

  execute 'reset role';
  execute 'set local role anon';
  failed := false;
  begin perform public.recent_recipient('+923007654301'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: anon refused';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
