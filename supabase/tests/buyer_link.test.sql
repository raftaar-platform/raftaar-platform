-- T-056 buyer confirmation link tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); hub_u uuid := gen_random_uuid();
  isb uuid; rs uuid; s_ok uuid; s_other uuid; isb_node uuid;
  r jsonb; j jsonb; awb1 text; awb2 text; awb3 text; tok1 text; tok3 text; n int;
  failed boolean; msg text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'bl' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u, hub_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Buyer Link Test ' || i from unnest(array[a1, a2, ok_u, other_u, hub_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  update public.profiles set email = 'shop-owner@example.test' where id = ok_u;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', isb_node);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone)
  values ('Link Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 908, 'Buyer link test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('buyer-link-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800, 'cod_minor', 350000, 'email', 'buyer1@example.test'),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Jinnah Super', 'city', isb, 'weight_g', 300, 'email', 'buyer3@example.test')));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';
  awb3 := r -> 'rows' -> 2 ->> 'awb';

  -- 1. links only for parcels with a buyer email; email queued with link; only a hash stored
  execute 'reset role';
  select count(*) into n from public.buyer_links bl join public.parcels p on p.id = bl.parcel_id
  where p.awb in (awb1, awb2, awb3);
  assert n = 2, 'two links, got ' || n;
  select substring(payload ->> 'link' from '/c/([A-Za-z0-9_-]{32})$') into tok1 from public.notifications
  where template = 'buyer_confirm' and payload ->> 'awb' = awb1;
  select substring(payload ->> 'link' from '/c/([A-Za-z0-9_-]{32})$') into tok3 from public.notifications
  where template = 'buyer_confirm' and payload ->> 'awb' = awb3;
  assert tok1 is not null and tok3 is not null and tok1 <> tok3, 'tokens in emails';
  assert (select payload ->> 'cod' from public.notifications where template = 'buyer_confirm' and payload ->> 'awb' = awb1) = 'PKR 3,500', 'cod text';
  assert not exists (select 1 from public.buyer_links where token_hash = tok1), 'token not stored in clear';

  -- 2. the buyer (anonymous) views the link; bad tokens give one error
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  j := public.buyer_link_view(tok1);
  assert j ->> 'awb' = awb1 and j ->> 'shop' = 'Link Shop' and j ->> 'stage' = 'booked', 'view: ' || j::text;
  assert (j ->> 'can_cancel')::boolean and not (j ->> 'confirmed')::boolean, 'fresh link';
  foreach msg in array array['short', repeat('A', 32), null] loop
    failed := false;
    begin perform public.buyer_link_view(msg);
    exception when check_violation then failed := sqlerrm = 'LINK_INVALID'; end;
    assert failed, 'bad token refused';
  end loop;

  -- 3. anon cannot read the table directly
  failed := false;
  begin perform 1 from public.buyer_links limit 1;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon blocked from table';

  -- 4. confirm with pin + landmark; inaccurate pin refused; parcel state unchanged
  failed := false;
  begin perform public.buyer_link_confirm(tok1, 33.72, 73.06, 500, null);
  exception when check_violation then failed := sqlerrm = 'PIN_NOT_ACCURATE'; end;
  assert failed, 'inaccurate pin refused';
  failed := false;
  begin perform public.buyer_link_confirm(tok1, 33.72, null, 20, null);
  exception when check_violation then failed := sqlerrm = 'PIN_INVALID'; end;
  assert failed, 'half pin refused';
  j := public.buyer_link_confirm(tok1, 33.720011, 73.060022, 18, 'Near the green mosque');
  assert (j ->> 'ok')::boolean, 'confirmed';
  j := public.buyer_link_view(tok1);
  assert (j ->> 'confirmed')::boolean and (j ->> 'pin')::boolean and j ->> 'landmark' = 'Near the green mosque', 'stored';

  -- 5. the seller sees the confirmation and pin; another seller does not
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  select count(*) into n from public.buyer_links bl join public.parcels p on p.id = bl.parcel_id
  where p.awb = awb1 and bl.confirmed_at is not null and bl.pin_lat = 33.720011;
  assert n = 1, 'seller sees confirmation';
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  select count(*) into n from public.buyer_links bl join public.parcels p on p.id = bl.parcel_id where p.awb = awb1;
  assert n = 0, 'other seller sees nothing';
  execute 'reset role';
  assert (select state from public.parcels where awb = awb1) = 'BOOKED', 'confirm does not move state';

  -- 6. cancel: needs a reason; before pickup -> CANCELLED, seller emailed
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.buyer_link_cancel(tok3, null);
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'reason required';
  j := public.buyer_link_cancel(tok3, 'not_ordered');
  assert (j ->> 'ok')::boolean, 'cancelled';
  j := public.buyer_link_view(tok3);
  assert j ->> 'stage' = 'cancelled' and not (j ->> 'can_cancel')::boolean and not (j ->> 'can_change')::boolean, 'closed after cancel';
  failed := false;
  begin perform public.buyer_link_confirm(tok3, null, null, null, 'Too late');
  exception when check_violation then failed := sqlerrm = 'TOO_LATE'; end;
  assert failed, 'no changes after cancel';
  execute 'reset role';
  assert (select state from public.parcels where awb = awb3) = 'CANCELLED', 'state cancelled';
  assert exists (select 1 from public.parcel_events e join public.parcels p on p.id = e.parcel_id
                 where p.awb = awb3 and e.event_type = 'buyer_cancelled' and e.to_state = 'CANCELLED'), 'event logged';
  assert exists (select 1 from public.notifications where template = 'buyer_cancelled'
                 and recipient_email = 'shop-owner@example.test' and payload ->> 'awb' = awb3), 'seller emailed';

  -- 7. after the hub receives the parcel the buyer can no longer cancel, but can still add a landmark
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.hub_receive(isb_node, array[awb1]);
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  failed := false;
  begin perform public.buyer_link_cancel(tok1, 'changed_mind');
  exception when check_violation then failed := sqlerrm = 'TOO_LATE'; end;
  assert failed, 'no cancel after pickup';
  j := public.buyer_link_view(tok1);
  assert j ->> 'stage' = 'on_the_way' and (j ->> 'can_change')::boolean, 'still can add landmark';
  perform public.buyer_link_confirm(tok1, null, null, null, 'Gate 2, blue door');

  -- 8. expired link refused
  execute 'reset role';
  update public.buyer_links set expires_at = now() - interval '1 minute'
  where parcel_id = (select id from public.parcels where awb = awb1);
  execute 'set local role anon';
  failed := false;
  begin perform public.buyer_link_view(tok1);
  exception when check_violation then failed := sqlerrm = 'LINK_EXPIRED'; end;
  assert failed, 'expired refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
