-- T-203: nightly KPI snapshot matches hand-made data. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
-- Parcels are inserted directly (no booking RPC), so no pricing rule set is needed on a fresh DB.
do $$
declare
  adm uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); u_r uuid := gen_random_uuid(); u_s uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; p1 uuid; p2 uuid; p3 uuid; failed boolean; today date := private.pk_now()::date;
  b public.kpi_daily; k public.kpi_daily; rep jsonb;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (adm, 'kd1@example.test'), (fin, 'kd4@example.test'),
    (u_r, 'kd2@example.test'), (u_s, 'kd3@example.test');
  insert into public.profiles (id, full_name) values (adm, 'KD Admin'), (fin, 'KD Finance'), (u_r, 'KD Rider'),
    (u_s, 'KD Seller') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin'), (fin, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k2, rd.profile_id || '/' || k2 || '.jpg', current_date + 365, 'VERIFIED', adm, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k2 where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;
  insert into public.sellers (business_name, status) values ('KD Shop', 'active') returning id into s_id;

  perform private.snapshot_kpi_day(today);
  select * into b from public.kpi_daily where day = today;
  assert b.open_incidents is not null, 'A: today has live open counts';

  for i in 1..3 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+92300765430' || i, 'House ' || i, city, 500, 0, 13500)
    returning id into p3;
    update public.parcels set state = 'CONFIRMED' where id = p3;
    update public.parcels set state = 'PICKED' where id = p3;
    update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p3;
    update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p3;
    if i = 1 then p1 := p3; elsif i = 2 then p2 := p3; end if;
  end loop;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id in (p1, p2);
  update public.parcels set state = 'ATTEMPT_FAILED' where id = p3;
  update public.parcels set state = 'RTO_INITIATED' where id = p3;

  perform private.snapshot_kpi_day(today);
  select * into k from public.kpi_daily where day = today;
  assert k.booked - b.booked = 3, 'B: 3 booked ' || row_to_json(k)::text;
  assert k.delivered - b.delivered = 2, 'B: 2 delivered';
  assert k.rto_returned - b.rto_returned = 1, 'B: 1 return';
  assert k.rto_outcomes - b.rto_outcomes = 3, 'B: 3 outcomes';
  assert (select count(*) from public.kpi_daily where day = today) = 1, 'B: one row per day';

  -- an older day filled in later has no "open now" counts
  perform private.snapshot_kpi_day(today - 20);
  assert (select open_incidents is null from public.kpi_daily where day = today - 20), 'C: old day open counts null';

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.kpi_daily_report(30); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: sellers refused';
  assert (select count(*) from public.kpi_daily) = 0, 'D: sellers see no rows';
  failed := false;
  begin perform private.snapshot_kpi_day(today); exception when insufficient_privilege then failed := true; end;
  assert failed, 'D: snapshot not callable by users';

  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  rep := public.kpi_daily_report(30);
  assert (rep -> 0 ->> 'day')::date = today, 'E: newest first ' || left(rep::text, 200);
  assert (rep -> 0 ->> 'delivered')::int = k.delivered, 'E: finance reads numbers';
  failed := false;
  begin insert into public.kpi_daily (day, booked, delivered, t1_on_time, t1_paid, rto_returned, rto_outcomes,
      cash_abs_diff_minor, cash_expected_minor) values (today - 40, 1, 1, 0, 0, 0, 0, 0, 0);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'E: no direct writes';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
