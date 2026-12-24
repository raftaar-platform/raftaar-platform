-- T-024 control-layer tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid();
  u_fin uuid := gen_random_uuid(); u_fin2 uuid := gen_random_uuid();
  s_a uuid; s_b uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; pay uuid;
  d public.disputes%rowtype; n int; failed boolean; e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  r record;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'c' || i || '@example.test' from unnest(array[u_a, u_b, u_rider, u_fin, u_fin2]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Control Person ' || i from unnest(array[u_a, u_b, u_rider, u_fin, u_fin2]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Shop A', 'active') returning id into s_a;
  insert into public.sellers (business_name, status) values ('Shop B', 'active') returning id into s_b;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_a, 'seller_owner', s_a), (u_b, 'seller_owner', s_b);
  insert into public.role_assignments (profile_id, role) values (u_fin, 'finance'), (u_fin2, 'finance');
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  -- T-073: riders need verified documents before they can be active
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_fin, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = any(array[u_rider]);
  update public.riders set active = true where profile_id = any(array[u_rider]);

  -- delivered prepaid parcel for seller A, buyer has email
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams, delivery_fee_minor)
  values ('PK', s_a, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'buyer@example.test',
      'House 1, Street 2', isb_city, 500, 23000) returning id into p1;
  update public.parcels set state = 'CONFIRMED' where id = p1;
  update public.parcels set state = 'PICKED' where id = p1;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p1;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id = p1;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p1;

  -- buyer emails queued once per milestone
  -- (the T-056 confirmation-link email is sent at booking and the T-535 rating email after
  -- delivery; neither is a milestone)
  select count(*) into n from public.notifications
  where recipient_email = 'buyer@example.test' and template not in ('buyer_confirm', 'delivery_rating');
  assert n = 2, 'out-for-delivery and delivered emails queued';
  select count(*) into n from public.notifications
  where recipient_email = 'buyer@example.test' and template not in ('buyer_confirm', 'delivery_rating') and channel = 'EMAIL' and status = 'PENDING';
  assert n = 2, 'queued as pending email (Release 1 email-first)';

  -- payout drafted before any dispute
  insert into public.payouts (seller_id, currency, amount_minor, due_by)
  values (s_a, 'PKR', 1000, now() + interval '24 hours') returning id into pay;
  insert into public.payout_items (payout_id, parcel_id, amount_minor) values (pay, p1, 1000);

  execute 'set local role authenticated';

  -- another seller cannot open a dispute on this parcel
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.open_dispute(p1, 'DAMAGED', 'Parcel arrived broken at the door'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only parties to the parcel can open a dispute';

  -- seller A opens one; a second is refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into d from public.open_dispute(p1, 'DAMAGED', 'Buyer says the box arrived crushed');
  assert d.status = 'OPEN', 'dispute opened';
  failed := false;
  begin perform public.open_dispute(p1, 'LATE', 'Also arrived late by two days'); exception when unique_violation then failed := true; end;
  assert failed, 'one open dispute per parcel';
  insert into storage.objects (bucket_id, name) values ('dispute-evidence', d.id::text || '/photo-1.jpg');
  perform public.add_dispute_note(d.id, 'Photo of the crushed box attached', d.id::text || '/photo-1.jpg');

  -- seller B cannot see it
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.disputes; assert n = 0, 'other sellers cannot see the dispute';

  -- BR-09: payout held while the dispute is open
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.approve_payout(pay); exception when check_violation then failed := true; end;
  assert failed, 'payout cannot be approved while a dispute is open';

  -- seller cannot resolve their own dispute
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.resolve_dispute(d.id, 'SELLER_COMPENSATED', 'Self-approved'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only admin or finance resolve disputes';

  -- finance resolves; payout is released
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into d from public.resolve_dispute(d.id, 'RAFTAAR_NOT_AT_FAULT', 'Packing was inadequate; photo shows no outer damage');
  assert d.status = 'REJECTED' and d.resolved_at is not null, 'dispute closed with outcome';
  perform public.approve_payout(pay);
  execute 'reset role';
  select count(*) into n from public.payouts where id = pay and status = 'APPROVED';
  assert n = 1, 'payout approved after the dispute closed';
  select count(*) into n from public.audit_log where entity_type = 'dispute' and entity_id = d.id::text;
  assert n = 1, 'resolution written to the audit log';

  -- a disputed parcel cannot be added to a payout
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, delivery_fee_minor)
  values ('PK', s_a, 'seller_portal', 'intra_city', 'Bilal', '+923007654321', 'Shop 5, Main Bazaar', isb_city, 900, 15000)
  returning id into p2;
  insert into public.disputes (parcel_id, raised_by, category, description)
  values (p2, u_a, 'COD_SHORT', 'Complaint about the collected amount');
  insert into public.payouts (seller_id, currency, amount_minor, due_by) values (s_a, 'PKR', 500, now()) returning id into pay;
  failed := false;
  begin
    insert into public.payout_items (payout_id, parcel_id, amount_minor) values (pay, p2, 500);
  exception when check_violation then failed := true; end;
  assert failed, 'disputed parcel cannot be added to a payout';

  -- dispute notes are append-only
  failed := false;
  begin update public.dispute_notes set note = 'edited' where dispute_id is not null; exception when insufficient_privilege then failed := true; end;
  assert failed, 'dispute notes cannot be edited';

  -- incidents: riders and staff may report; sellers may not
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.report_incident('ACCIDENT', 3::smallint, 'Bike skidded on wet road near F-6'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot report operational incidents';
  perform set_config('request.jwt.claims', json_build_object('sub', u_rider, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.report_incident('ACCIDENT', 3::smallint, 'Bike skidded on wet road near F-6', isb, p1);
  select count(*) into n from public.incidents where reported_by = u_rider and rider_id = u_rider;
  assert n = 1, 'rider incident recorded';

  -- offline sync: idempotent by client event id
  select count(*) into n from public.submit_offline_events('device-001', jsonb_build_array(
    jsonb_build_object('client_event_id', e1, 'event_type', 'scan_pickup', 'payload', jsonb_build_object('awb', 'REPK0000000018'), 'client_created_at', now()),
    jsonb_build_object('client_event_id', e2, 'event_type', 'delivery_attempt', 'payload', '{}'::jsonb, 'client_created_at', now())));
  assert n = 2, 'two events accepted';
  for r in select * from public.submit_offline_events('device-001', jsonb_build_array(
    jsonb_build_object('client_event_id', e1, 'event_type', 'scan_pickup', 'payload', '{}'::jsonb, 'client_created_at', now()))) loop
    assert r.duplicate, 'resubmitted event reported as duplicate';
  end loop;
  select count(*) into n from public.sync_inbox; assert n = 2, 'rider sees exactly two stored events';
  execute 'reset role';

  failed := false;
  begin update public.sync_inbox set payload = '{"tampered": true}' where client_event_id = e1; exception when insufficient_privilege then failed := true; end;
  assert failed, 'stored offline event content cannot change';
  update public.sync_inbox set status = 'APPLIED', processed_at = now() where client_event_id = e2;
  failed := false;
  begin delete from public.sync_inbox where client_event_id = e2; exception when insufficient_privilege then failed := true; end;
  assert failed, 'offline events are never deleted';

  raise exception 'ALL_TESTS_PASSED';
end $$;
