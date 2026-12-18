-- T-147: KPI numbers match hand-made data. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); u_r uuid := gen_random_uuid(); u_s uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; p1 uuid; p2 uuid; p3 uuid; k jsonb; failed boolean; today date := private.pk_now()::date;
  base jsonb;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (adm, 'kp1@example.test'), (u_r, 'kp2@example.test'), (u_s, 'kp3@example.test');
  insert into public.profiles (id, full_name) values (adm, 'KPI Admin'), (u_r, 'KPI Rider'), (u_s, 'KPI Seller') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k2, rd.profile_id || '/' || k2 || '.jpg', current_date + 365, 'VERIFIED', adm, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k2 where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;
  insert into public.sellers (business_name, status) values ('KPI Shop', 'active') returning id into s_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  base := public.kpi_summary(today, today, isb);
  execute 'reset role';

  for i in 1..3 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+92300123450' || i, 'House ' || i, city, 500, 0, 13500)
    returning id into p3;
    update public.parcels set state = 'CONFIRMED' where id = p3;
    update public.parcels set state = 'PICKED' where id = p3;
    update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p3;
    update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p3;
    if i = 1 then p1 := p3; elsif i = 2 then p2 := p3; end if;
  end loop;
  -- p1 delivered first time; p2 fails once then delivered; p3 fails and goes back to the seller
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p1;
  update public.parcels set state = 'ATTEMPT_FAILED' where id in (p2, p3);
  update public.parcels set state = 'OUT_FOR_DELIVERY' where id = p2;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p2;
  update public.parcels set state = 'RTO_INITIATED' where id = p3;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.kpi_summary(today, today); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: sellers cannot see KPIs';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.kpi_summary(today, today - 1); exception when check_violation then failed := true; end;
  assert failed, 'A: bad range';
  k := public.kpi_summary(today, today, isb);
  assert (k -> 'first_attempt' ->> 'delivered')::int - (base -> 'first_attempt' ->> 'delivered')::int = 2, 'B: 2 delivered ' || k::text;
  assert (k -> 'first_attempt' ->> 'first_attempt')::int - (base -> 'first_attempt' ->> 'first_attempt')::int = 1, 'B: 1 first time';
  assert (k -> 'rto' ->> 'returned')::int - (base -> 'rto' ->> 'returned')::int = 1, 'C: 1 return';
  assert (k -> 'rto' ->> 'outcomes')::int - (base -> 'rto' ->> 'outcomes')::int = 3, 'C: 3 outcomes';
  assert (k -> 'hub_dwell' ->> 'exits')::int - (base -> 'hub_dwell' ->> 'exits')::int = 3, 'D: 3 hub exits';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
