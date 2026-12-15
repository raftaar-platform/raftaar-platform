-- T-136 returns to seller. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_isb uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; a1 text; a2 text; v_code text; b uuid; n int; failed boolean; lst jsonb;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_isb, 'isb-r@example.test'), (u_out, 'out-r@example.test');
  insert into public.profiles (id, full_name) values (u_isb, 'ISB Staff'), (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values (u_isb, 'hub_staff', isb);
  insert into public.sellers (business_name, status) values ('Return Shop', 'active') returning id into s_id;
  for i in 1..2 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
        destination_node_id, receiver_name, receiver_phone, receiver_address, receiver_city_id,
        weight_grams, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Buyer ' || i, '+92300765431' || i,
        'House ' || i || ', F-7, Islamabad', city, 500, 13500);
  end loop;
  select awb into a1 from public.parcels where seller_id = s_id order by awb limit 1;
  select awb into a2 from public.parcels where seller_id = s_id order by awb offset 1 limit 1;
  update public.parcels set state = 'CONFIRMED' where seller_id = s_id;
  update public.parcels set state = 'PICKED' where seller_id = s_id;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where seller_id = s_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.start_return(isb, a1, 'REFUSED'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'outsider cannot start a return';

  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.start_return(isb, a1, 'BORED'); exception when check_violation then failed := true; end;
  assert failed, 'reason must be from the list';
  perform public.start_return(isb, a1, 'REFUSED');
  perform public.start_return(isb, lower(a2), 'SELLER_REQUEST');
  assert (select count(*) from public.parcels where seller_id = s_id and state = 'RTO_INITIATED') = 2, 'both returning';
  assert exists (select 1 from public.parcel_events e join public.parcels p on p.id = e.parcel_id
                 where p.awb = a1 and e.event_type = 'rto_started' and e.reason_code = 'REFUSED'), 'reason recorded';
  failed := false;
  begin perform public.start_return(isb, a1, 'REFUSED'); exception when check_violation then failed := true; end;
  assert failed, 'cannot start twice';

  lst := public.hub_returns(isb);
  assert jsonb_array_length(lst) = 2 and lst -> 0 ->> 'seller' = 'Return Shop', 'returns listed with seller';

  v_code := public.batch_returns(isb, s_id);
  assert v_code like 'RT-ISB-HUB-01-%', 'batch code';
  failed := false;
  begin perform public.batch_returns(isb, s_id); exception when check_violation then failed := true; end;
  assert failed, 'nothing left to batch';
  select id into b from public.rto_batches rb where rb.code = v_code;

  failed := false;
  begin perform public.hand_over_return_batch(b, 'x'); exception when check_violation then failed := true; end;
  assert failed, 'receiver name required';
  n := public.hand_over_return_batch(b, 'Shop owner');
  assert n = 2, 'two parcels handed back';
  assert (select count(*) from public.parcels where seller_id = s_id and state = 'RTO_DELIVERED') = 2, 'returned';
  failed := false;
  begin perform public.hand_over_return_batch(b, 'Shop owner'); exception when check_violation then failed := true; end;
  assert failed, 'cannot hand over twice';

  execute 'set local role anon';
  failed := false;
  begin perform public.hub_returns(isb); exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon refused';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
