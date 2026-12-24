-- T-520 (ADR 0037): late deliveries credit the delivery fee to the seller automatically.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_rider uuid := gen_random_uuid(); u_hub uuid := gen_random_uuid();
  s_id uuid; isb uuid; isb_city uuid; p1 uuid; p2 uuid; p3 uuid; r jsonb; awb1 text;
  old_pick timestamptz := now() - interval '10 days';
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_rider, 'dp-r@example.test'), (u_hub, 'dp-h@example.test');
  insert into public.profiles (id, full_name) values (u_rider, 'DP Rider'), (u_hub, 'DP Hub');
  insert into public.sellers (business_name, status) values ('Ahmed Promise Store', 'active') returning id into s_id;
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_hub, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;

  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed', '+923001234567', 'House 1, Street 2', isb_city, 400, 0, 30000)
  returning id, awb into p1, awb1;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Sara', '+923001234568', 'House 3, Street 4', isb_city, 400, 0, 30000)
  returning id into p2;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6', isb_city, 400, 0, 30000)
  returning id into p3;

  update public.parcels set state = 'CONFIRMED' where id in (p1, p2, p3);
  update public.parcels set state = 'PICKED' where id in (p1, p2, p3);
  -- p1 and p3 were picked up 10 days ago (an earlier pickup event counts)
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, occurred_at)
  values (p1, 'state_change', 'CONFIRMED', 'PICKED', old_pick), (p3, 'state_change', 'CONFIRMED', 'PICKED', old_pick);
  -- p3: the buyer refused once, so the delay is not ours
  insert into public.parcel_events (parcel_id, event_type, reason_code, occurred_at)
  values (p3, 'attempt_failed', 'buyer_refused', now() - interval '5 days');
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id in (p1, p2, p3);
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_rider where id in (p1, p2, p3);
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now()
  where id in (p1, p2, p3);

  -- A. promise date counts working days from the first pickup
  assert private.add_working_days(date '2026-12-26', 1) = date '2026-12-28', 'A: Sunday skipped';
  assert private.delivery_promise_on(p2) >= current_date, 'A: today pickup promised from today';

  -- B. only p1 is credited, the full fee, once
  assert (select count(*) from public.late_delivery_credits where seller_id = s_id) = 1, 'B: one credit';
  assert (select credit_minor from public.late_delivery_credits where parcel_id = p1) = 30000, 'B: full fee';
  assert (select count(*) from public.ledger_entries e join public.journals j on j.id = e.journal_id
          where j.idempotency_key = 'late_credit:' || p1) = 2, 'B: balanced journal';
  assert (select sum(e.amount_minor) from public.ledger_entries e join public.journals j on j.id = e.journal_id
          join public.ledger_accounts a on a.id = e.account_id
          where j.idempotency_key = 'late_credit:' || p1 and a.type = 'SELLER_PAYABLE') = -30000, 'B: owed to seller';

  -- C. public tracking shows the promise and the credit
  execute 'set local role anon';
  r := public.track_parcel(awb1);
  assert r ->> 'promised_on' is not null and (r ->> 'late_credited')::boolean, 'C: track ' || r::text;

  raise exception 'ALL_TESTS_PASSED';
end $$;
