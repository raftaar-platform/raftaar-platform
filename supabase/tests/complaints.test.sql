-- T-110 complaints tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid;
  r jsonb; awb1 text; awb2 text; n int; failed boolean; msg text; d public.disputes; pid uuid;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'compl' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Compl Person ' || i from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone)
  values ('Compl Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 905, 'Compl test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('compl-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 2, Saddar', 'city', rwp, 'weight_g', 800, 'cod_minor', 300000),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';

  select id into pid from public.parcels where awb = awb1;

  -- 1. the seller opens a complaint and gets a reference to quote
  d := public.open_dispute(pid, 'DAMAGED', 'Buyer says the box arrived crushed.');
  assert d.ref ~ '^RXC-[0-9]{6}$' and d.status = 'OPEN', 'complaint opened with a reference: ' || coalesce(d.ref, 'null');
  perform public.add_dispute_note(d.id, 'Photo sent on WhatsApp.');

  -- 2. only one open complaint per parcel
  failed := false;
  begin perform public.open_dispute(pid, 'LATE', 'Second complaint on the same parcel.');
  exception when unique_violation then failed := true; end;
  assert failed, 'second open complaint refused';

  -- 3. another seller can neither see nor add to it
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.disputes where id = d.id) = 0, 'other seller cannot read';
  failed := false;
  begin perform public.add_dispute_note(d.id, 'Hello');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'other seller cannot add notes';

  -- 4. the seller cannot move it into review; an admin with 2FA can, once
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.review_dispute(d.id);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller cannot review';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_dispute(d.id);
  assert (select status from public.disputes where id = d.id) = 'UNDER_REVIEW', 'under review';
  failed := false;
  begin perform public.review_dispute(d.id);
  exception when check_violation then failed := true; end;
  assert failed, 'review only once';

  -- 5. admin resolves; the seller sees the outcome and can no longer add notes
  perform public.resolve_dispute(d.id, 'SELLER_COMPENSATED', 'Damage confirmed; Rs 500 added to the next payout.', 50000);
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select status || '|' || outcome from public.disputes where id = d.id) = 'RESOLVED|SELLER_COMPENSATED', 'resolved';
  assert (select count(*) from public.dispute_notes where dispute_id = d.id) = 1, 'seller reads the notes';
  failed := false;
  begin perform public.add_dispute_note(d.id, 'Thanks');
  exception when check_violation then failed := true; end;
  assert failed, 'closed complaint takes no notes';
  execute 'reset role';
  assert (select count(*) from public.audit_log where entity_id = d.id::text) = 2, 'review and resolve audited';

  raise exception 'ALL_TESTS_PASSED';
end $$;
