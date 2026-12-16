-- T-138 counter collection with a collection code. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_st uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; pid uuid; a text; v_code text; r text; res jsonb; failed boolean;
  cash_before bigint; cash_after bigint; view jsonb;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_st, 'st-k@example.test'), (u_out, 'out-k@example.test');
  insert into public.profiles (id, full_name) values (u_st, 'Counter Staff'), (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values (u_st, 'hub_staff', isb);
  insert into public.sellers (business_name, status) values ('Collect Shop', 'active') returning id into s_id;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
      destination_node_id, receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
      weight_grams, delivery_fee_minor, cod_amount_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923007654399', 'buyer-k@example.test',
      'Collect at hub', city, 500, 13500, 250000)
  returning id, awb into pid, a;
  update public.parcels set state = 'CONFIRMED' where id = pid;
  update public.parcels set state = 'PICKED' where id = pid;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = pid;
  update public.parcels set state = 'IN_TRANSIT' where id = pid;
  update public.parcels set state = 'DEST_HUB' where id = pid;
  cash_before := private.node_cash_minor(isb);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.ready_for_collection(isb, a); exception when insufficient_privilege then failed := true; end;
  assert failed, 'outsider cannot issue a collection code';

  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  -- no code yet
  assert public.collect_at_counter(isb, a, '123456', 'Ahmed', pid::text || '/photo-1.jpg') = 'no_code', 'needs a code first';
  res := public.ready_for_collection(isb, a);
  assert (res ->> 'emailed')::boolean, 'code emailed';
  failed := false;
  begin perform 1 from private.collection_codes; exception when insufficient_privilege then failed := true; end;
  assert failed, 'staff cannot read codes';
  assert jsonb_array_length(public.counter_collections(isb)) >= 1, 'waiting list';

  execute 'reset role';
  select code into v_code from private.collection_codes where parcel_id = pid;
  assert exists (select 1 from public.notifications where template = 'collection_code'
                 and payload ->> 'code' = v_code and recipient_email = 'buyer-k@example.test'), 'email queued with code';
  insert into storage.objects (bucket_id, name) values ('pod-photos', pid::text || '/photo-1.jpg');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  r := public.collect_at_counter(isb, a, case when v_code = '000000' then '111111' else '000000' end, 'Ahmed', pid::text || '/photo-1.jpg');
  assert r = 'wrong_code', 'wrong code refused';
  assert public.collect_at_counter(isb, a, v_code, 'A', pid::text || '/photo-1.jpg') = 'name', 'name needed';
  assert public.collect_at_counter(isb, a, v_code, 'Ahmed', pid::text || '/missing.jpg') = 'photo', 'photo needed';
  r := public.collect_at_counter(isb, a, v_code, 'Ahmed', pid::text || '/photo-1.jpg');
  assert r = 'ok', 'collected';

  execute 'reset role';
  assert exists (select 1 from public.parcels where id = pid and state = 'DELIVERED' and pod_method = 'COUNTER_OTP'
                 and pod_receiver_name = 'Ahmed'), 'delivered with counter proof';
  cash_after := private.node_cash_minor(isb);
  assert cash_after - cash_before = 250000, 'COD posted to the hub cash';
  assert exists (select 1 from private.collection_codes where parcel_id = pid and used_at is not null), 'code used';

  -- a door delivery without GPS is still refused
  failed := false;
  begin
    update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'x/y.jpg', delivered_at = now()
    where id = (select id from public.parcels where state = 'OUT_FOR_DELIVERY' limit 1);
    if not found then raise check_violation; end if;
  exception when check_violation then failed := true; end;
  assert failed, 'door delivery still needs GPS';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
