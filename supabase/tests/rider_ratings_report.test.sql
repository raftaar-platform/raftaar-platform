-- T-538: ratings report for ops; admins and hub managers only. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_r uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_sell uuid := gen_random_uuid();
  sid uuid; isb uuid; city uuid; q uuid; i int; j jsonb; failed boolean;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_r, 'rr-r@example.test'), (u_adm, 'rr-a@example.test'), (u_sell, 'rr-s@example.test');
  insert into public.profiles (id, full_name) values (u_r, 'Rider One'), (u_adm, 'Admin'), (u_sell, 'Seller') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (u_adm, 'admin');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Rate Shop', 'active', 'approved', city) returning id into sid;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_sell, 'seller_owner', sid);
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  for i in 1..10 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
    returning id into q;
    insert into public.delivery_ratings (parcel_id, rider_id, token_hash, stars, comment, rated_at)
    values (q, u_r, md5(random()::text) || md5(random()::text), case when i <= 2 then 1 else 5 end,
            case when i = 1 then 'Rider was rude' end, now());
  end loop;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sell, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.rider_ratings_report(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot see the report';
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := public.rider_ratings_report();
  assert (j -> 'riders' -> 0 ->> 'ratings')::int = 10 and (j -> 'riders' -> 0 ->> 'low')::int = 2, 'rider row';
  assert (j -> 'riders' -> 0 ->> 'average')::numeric = 4.20, 'average from 10';
  assert jsonb_array_length(j -> 'low') = 2, 'two low ratings listed';
  assert exists (select 1 from jsonb_array_elements(j -> 'low') e where e ->> 'comment' = 'Rider was rude'), 'comment shown';

  raise exception 'ALL_TESTS_PASSED';
end $$;
