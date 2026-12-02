-- T-105 seller pickup tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid;
  r jsonb; awb1 text; awb2 text; awb3 text; n int; failed boolean; msg text; p jsonb; d date;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'pickup' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Pickup Person ' || i from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone, pickup_address)
  values ('Pickup Shop', 'active', 'approved', 'C', isb, '+923000000001', 'Shop 1, Sample Market, Blue Area') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 904, 'Pickup test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('pickup-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 2, Saddar', 'city', rwp, 'weight_g', 800, 'cod_minor', 300000),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Main Bazaar', 'city', isb, 'weight_g', 300)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';
  awb3 := r -> 'rows' -> 2 ->> 'awb';

  -- the day after tomorrow in Pakistan, so the same-day cut-off never interferes
  d := (now() at time zone 'Asia/Karachi')::date + 2;

  -- 1. the seller asks for a pickup of both parcels
  p := public.request_pickup(array[awb1, awb2], d, 'morning', ' Gate 2 ');
  assert (p ->> 'parcels')::int = 2 and (p ->> 'ref') ~ '^RXP-[0-9]{6}$', 'pickup created: ' || p::text;
  assert (select address || '|' || coalesce(note, '') from public.seller_pickups where id = (p ->> 'id')::uuid)
    = 'Shop 1, Sample Market, Blue Area|Gate 2', 'address copied from the seller, note trimmed';
  assert (select state from public.parcels where awb = awb1) = 'BOOKED', 'parcel state unchanged';

  -- 2. the same parcel cannot be in two open pickups
  failed := false;
  begin perform public.request_pickup(array[awb1], d, 'evening');
  exception when unique_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'ALREADY_IN_PICKUP', 'double claim refused';

  -- 3. dates outside today..+7 are refused
  failed := false;
  begin perform public.request_pickup(array[awb1], d + 30, 'evening');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'BAD_DATE', 'far date refused';

  -- 4. another seller cannot use these parcels or see the pickup
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.request_pickup(array[awb1], d, 'morning');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg in ('PARCEL_NOT_READY', 'NO_PICKUP_ADDRESS'), 'foreign parcels refused: ' || coalesce(msg, '');
  assert (select count(*) from public.seller_pickups where id = (p ->> 'id')::uuid) = 0, 'other seller cannot read';
  failed := false;
  begin perform public.cancel_pickup((p ->> 'id')::uuid);
  exception when no_data_found then failed := true; end;
  assert failed, 'other seller cannot cancel';

  -- 5. admin (2FA) works the queue: no skipping steps
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.set_pickup_status((p ->> 'id')::uuid, 'COLLECTED');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'BAD_STEP', 'cannot skip to collected';
  perform public.set_pickup_status((p ->> 'id')::uuid, 'SCHEDULED');

  -- 6. once scheduled, the seller can no longer cancel
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.cancel_pickup((p ->> 'id')::uuid);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'CANNOT_CANCEL', 'seller cannot cancel a scheduled pickup';

  -- 7. admin marks collected; every step is in the audit log
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.set_pickup_status((p ->> 'id')::uuid, 'COLLECTED');
  execute 'reset role';
  assert (select count(*) from public.audit_log where entity_type = 'seller_pickup' and entity_id = p ->> 'id') = 3,
    'requested, scheduled, collected audited';
  execute 'set local role authenticated';

  -- 8. a collected parcel cannot be asked for again; a seller can cancel a request not yet scheduled
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.request_pickup(array[awb2], d, 'afternoon');
  exception when unique_violation then failed := true; end;
  assert failed, 'collected parcel cannot be requested again';
  p := public.request_pickup(array[awb3], d, 'afternoon');
  perform public.cancel_pickup((p ->> 'id')::uuid);
  assert (select status from public.seller_pickups where id = (p ->> 'id')::uuid) = 'CANCELLED', 'seller cancels a requested pickup';

  -- the cancelled parcel can be asked for again
  assert (public.request_pickup(array[awb3], d, 'evening') ->> 'parcels')::int = 1, 'cancelled frees the parcel';

  -- 9. admin without 2FA cannot work the queue
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.set_pickup_status((p ->> 'id')::uuid, 'SCHEDULED');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'admin needs 2FA';

  raise exception 'ALL_TESTS_PASSED';
end $$;
