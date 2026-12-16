-- T-141 (FL-21): complaint window, evidence, compensation into payout, maker-checker, appeal.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); u_a1 uuid := gen_random_uuid(); u_a2 uuid := gen_random_uuid(); u_r uuid := gen_random_uuid();
  s_id uuid; isb uuid; isb_city uuid; p1 uuid; p_old uuid; d public.disputes; v_res text; failed boolean;
  comp uuid; pay public.payouts; v jsonb; payable_acc uuid;
begin
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'da' || i || '@example.test'
  from unnest(array[u_seller, u_a1, u_a2, u_r]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Dispute Person ' || i
  from unnest(array[u_seller, u_a1, u_a2, u_r]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.sellers (business_name, status) values ('Shop D', 'active') returning id into s_id;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_seller, 'seller_owner', s_id);
  insert into public.role_assignments (profile_id, role) values (u_a1, 'admin'), (u_a2, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_a1, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = u_r;
  update public.riders set active = true where profile_id = u_r;

  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor,
      delivery_fee_minor, declared_value_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234588', 'House 1', isb_city, 500,
      1000000, 23000, 0) returning id into p1;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234577', 'House 2', isb_city, 500, 0, 23000)
  returning id into p_old;
  update public.parcels set state = 'CONFIRMED' where id = p_old;
  update public.parcels set state = 'PICKED' where id = p_old;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p_old;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p_old;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() - interval '8 days' where id = p_old;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  -- A. window: 8 days after delivery is too late for the seller
  failed := false;
  begin perform public.open_dispute(p_old, 'DAMAGED', 'Box crushed, found out late.');
  exception when check_violation then failed := sqlerrm = 'DISPUTE_WINDOW_CLOSED'; end;
  assert failed, 'A: window closed';
  d := public.open_dispute(p1, 'DAMAGED', 'Buyer says the box arrived crushed.');

  -- B. evidence must be an upload in this complaint's folder
  failed := false;
  begin perform public.add_dispute_note(d.id, 'Photo attached', d.id::text || '/missing.jpg');
  exception when check_violation then failed := sqlerrm = 'EVIDENCE_MISSING'; end;
  assert failed, 'B: missing evidence refused';
  insert into storage.objects (bucket_id, name) values ('dispute-evidence', d.id::text || '/photo-1.jpg');
  perform public.add_dispute_note(d.id, 'Photo attached', d.id::text || '/photo-1.jpg');

  -- C. evidence pack for admins only; compensation over cap refused; above Rs 5,000 waits
  failed := false;
  begin perform public.dispute_evidence_pack(d.id); exception when insufficient_privilege then failed := true; end;
  assert failed, 'C: seller cannot read the pack';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.dispute_evidence_pack(d.id);
  assert v -> 'parcel' ->> 'cap_minor' = '1000000' and jsonb_array_length(v -> 'notes') = 1, 'C: pack ' || v::text;
  failed := false;
  begin perform public.resolve_dispute(d.id, 'SELLER_COMPENSATED', 'Damage confirmed', 2000000);
  exception when check_violation then failed := sqlerrm = 'AMOUNT_OVER_CAP'; end;
  assert failed, 'C: over cap refused';
  failed := false;
  begin perform public.resolve_dispute(d.id, 'SELLER_COMPENSATED', 'Damage confirmed');
  exception when check_violation then failed := sqlerrm = 'AMOUNT_REQUIRED'; end;
  assert failed, 'C: amount required';
  perform public.resolve_dispute(d.id, 'PARTIAL', 'Half the value', 600000);
  select id into comp from public.dispute_compensations where dispute_id = d.id;
  assert (select status from public.dispute_compensations where id = comp) = 'PENDING_APPROVAL', 'C: waits for second person';
  assert public.approve_compensation(comp) = 'maker_checker', 'C: same person cannot approve';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.approve_compensation(comp) = 'ok', 'C: second person approves';

  execute 'reset role';
  select id into payable_acc from public.ledger_accounts where type = 'SELLER_PAYABLE' and seller_id = s_id;
  assert (select e.amount_minor from public.ledger_entries e
          join public.dispute_compensations c on c.journal_id = e.journal_id
          where c.id = comp and e.account_id = payable_acc) = -600000, 'C: seller is owed the compensation';
  -- D. the morning payout includes it once
  pay := private.make_seller_payout(s_id);
  assert pay.id is not null and pay.amount_minor > 500000, 'D: payout includes compensation (less the fee owed) ' || coalesce(pay.amount_minor::text, 'none');
  assert (select payout_id from public.dispute_compensations where id = comp) = pay.id, 'D: linked to payout';

  -- E. appeal: once, within 7 days, by the seller; decided by another person
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_seller, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.appeal_dispute(d.id, 'short') = 'reason', 'E: reason needed';
  assert public.appeal_dispute(d.id, 'The full value should be paid, see invoice.') = 'ok', 'E: appealed';
  assert public.appeal_dispute(d.id, 'Again please, second appeal.') = 'already', 'E: one appeal';
  assert private.parcel_has_open_dispute(p1), 'E: open appeal holds the parcel';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.decide_appeal(d.id, 'SELLER_COMPENSATED', 'Invoice checked', 400000) = 'same_person', 'E: not the first resolver';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.decide_appeal(d.id, 'SELLER_COMPENSATED', 'Invoice checked', 500000);
  exception when check_violation then failed := sqlerrm = 'AMOUNT_OVER_CAP'; end;
  assert failed, 'E: total stays within the cap';
  v_res := public.decide_appeal(d.id, 'SELLER_COMPENSATED', 'Invoice checked', 400000);
  assert v_res = 'ok', 'E: decided ' || v_res;
  assert public.decide_appeal(d.id, 'SELLER_COMPENSATED', 'Again', null) = 'decided', 'E: final';
  execute 'reset role';
  assert (select count(*) from public.dispute_compensations where dispute_id = d.id and status = 'POSTED') = 2, 'E: appeal top-up posted';
  assert not private.parcel_has_open_dispute(p1), 'E: hold released';
  assert (select outcome from public.disputes where id = d.id) = 'SELLER_COMPENSATED', 'E: outcome changed';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
