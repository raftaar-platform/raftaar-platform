-- T-143 step 6: COD hand-over at a partner outlet earns Rs 20 once; the day report reconciles
-- receipts to the ledger and shows the hand-over cash. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); shop uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  isb uuid; app uuid; out_node uuid; s_id uuid; pid uuid; r jsonb; failed boolean;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'od' || i || '@example.test' from unnest(array[a1, shop, fin, outsider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'OD ' || i from unnest(array[a1, shop, fin, outsider]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (fin, 'finance');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.apply_as_partner('outlet', 'Ahmed Mobiles', 'Ahmed', '+923001234501', isb, 'Shop 5, Main Road, G-9 Markaz', '1234');
  execute 'reset role';
  select id into app from public.partner_applications where applicant_id = shop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_partner_application(app, true, 'ISB-OUT-78');
  execute 'reset role';
  select id into out_node from public.nodes where code = 'ISB-OUT-78';

  insert into public.sellers (business_name, status) values ('Shop R', 'active') returning id into s_id;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', out_node, out_node, 'Ahmed', '+923001234566', 'Collect at outlet', isb,
      500, 150000, 23000) returning id into pid;
  update public.parcels set state = 'CONFIRMED' where id = pid;
  update public.parcels set state = 'PICKED' where id = pid;
  update public.parcels set state = 'IN_HUB', current_node_id = out_node where id = pid;
  update public.parcels set state = 'IN_TRANSIT' where id = pid;
  update public.parcels set state = 'DEST_HUB' where id = pid;
  update public.parcels set state = 'DELIVERED', pod_method = 'COUNTER_OTP', pod_photo_path = pid::text || '/photo-1.jpg',
      pod_receiver_name = 'Ahmed', delivered_at = now() where id = pid;

  -- A. Rs 20 hand-over commission, once
  assert (select amount_minor from public.partner_commissions where node_id = out_node and parcel_id = pid
          and kind = 'outlet_cod_handover') = 2000, 'A: Rs 20 commission';
  assert (select count(*) from public.partner_commissions where parcel_id = pid) = 1, 'A: once';

  -- B. day report: outlet staff and finance only; COD hand-over cash shown; receipts match ledger
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.node_day_report(out_node, private.pk_now()::date); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: outsider refused';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.node_day_report(out_node, private.pk_now()::date);
  assert (r -> 'counter_cod' ->> 'cod_minor')::bigint = 150000 and (r -> 'counter_cod' ->> 'parcels')::int = 1, 'B: hand-over COD ' || r::text;
  assert (r -> 'receipts' ->> 'match')::boolean, 'B: receipts match ledger';
  assert (r -> 'commission' ->> 'amount_minor')::bigint = 2000, 'B: commission today';
  assert (r ->> 'cash_now_minor')::bigint >= 150000, 'B: cash held includes hand-over COD';
  assert exists (select 1 from jsonb_array_elements(r -> 'cash_by_kind') e where (e ->> 'in_minor')::bigint = 150000), 'B: by kind';
  perform set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.node_day_report(out_node, private.pk_now()::date);
  assert r -> 'node' ->> 'code' = 'ISB-OUT-78', 'B: outlet staff see own report';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
