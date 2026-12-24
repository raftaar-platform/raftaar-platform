-- T-535: the buyer rates the delivery from a private emailed link; one rating per parcel; a
-- rider's score counts from 10 ratings; low-rated new riders are flagged in rider referrals.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_r uuid := gen_random_uuid(); u_new uuid := gen_random_uuid(); u_fi uuid := gen_random_uuid();
  sid uuid; isb uuid; city uuid; p uuid; tok text; j jsonb; i int; q uuid;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  execute 'set constraints all immediate';
  update public.email_settings set buyer_links_enabled = true;
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_r, 'rt-r@example.test'), (u_new, 'rt-n@example.test'), (u_fi, 'rt-f@example.test');
  insert into public.profiles (id, full_name) values (u_r, 'Rider One'), (u_new, 'Rider New'), (u_fi, 'Fin') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (u_fi, 'finance');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Rate Shop', 'active', 'approved', city, '+923004460001', 'Shop 1, Street 2, G-9') returning id into sid;
  insert into public.riders (profile_id, home_node_id, kind) values (u_r, isb, 'employee'), (u_new, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_fi, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id in (u_r, u_new);
  update public.riders set active = true where profile_id in (u_r, u_new);

  -- A. delivery with a buyer email -> rating link emailed; only a hash stored
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'buyer-rt@example.test',
      'House 5, Street 6, G-10', city, 400, 0, 15000) returning id into p;
  update public.parcels set state = 'CONFIRMED' where id = p;
  update public.parcels set state = 'PICKED' where id = p;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p;
  update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = u_r where id = p;
  update public.parcels set state = 'DELIVERED', pod_method = 'EMAIL_OTP', pod_photo_path = 'pod/photo-1.jpg',
      pod_lat = 33.7, pod_lng = 73.05, pod_accuracy_m = 10, delivered_at = now() where id = p;
  select substring(payload ->> 'link' from '/r/([A-Za-z0-9_-]{32})$') into tok from public.notifications
  where template = 'delivery_rating' and dedupe_key = 'delivery_rating:' || p::text;
  assert tok is not null, 'A: link emailed';
  assert not exists (select 1 from public.delivery_ratings where token_hash = tok), 'A: token not stored in clear';
  assert (select rider_id from public.delivery_ratings where parcel_id = p) = u_r, 'A: rider recorded';

  -- B. the buyer (anonymous) rates once
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  j := public.rating_view(tok);
  assert j ->> 'shop' = 'Rate Shop' and not (j ->> 'rated')::boolean, 'B: view';
  assert public.rate_delivery(tok, 6) = 'stars', 'B: 1 to 5 only';
  assert public.rate_delivery(repeat('A', 32), 5) = 'invalid', 'B: wrong link';
  assert public.rate_delivery(tok, 5, '  Very polite rider  ') = 'ok', 'B: rated';
  assert public.rate_delivery(tok, 1) = 'already', 'B: once';
  execute 'reset role';
  assert (select stars = 5 and comment = 'Very polite rider' from public.delivery_ratings where parcel_id = p), 'B: saved';

  -- C. the score counts from 10 ratings
  for i in 1..8 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
    returning id into q;
    insert into public.delivery_ratings (parcel_id, rider_id, token_hash, stars, rated_at)
    values (q, u_r, md5(random()::text) || md5(random()::text), 4, now());
  end loop;
  assert private.rider_rating(u_r) ->> 'average' is null and (private.rider_rating(u_r) ->> 'count')::int = 9, 'C: 9 is too few';
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
  returning id into q;
  insert into public.delivery_ratings (parcel_id, rider_id, token_hash, stars, rated_at)
  values (q, u_r, md5(random()::text) || md5(random()::text), 4, now());
  assert (private.rider_rating(u_r) ->> 'average')::numeric = 4.10, 'C: average from 10';

  -- D. rider referral: a new rider averaging under 4.5 is flagged, not paid
  insert into public.rider_referrals (referred_rider_id, referrer_rider_id, code, status, qualified_at, release_after)
  values (u_new, u_r, 'RD-ABCDEF', 'HELD', now() - interval '15 days', now() - interval '1 day');
  for i in 1..10 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
        receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
    values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
    returning id into q;
    insert into public.delivery_ratings (parcel_id, rider_id, token_hash, stars, rated_at)
    values (q, u_new, md5(random()::text) || md5(random()::text), 3, now());
  end loop;
  assert private.release_due_rider_referrals() = 0, 'D: not paid';
  assert (select flags from public.rider_referrals where referred_rider_id = u_new) = array['low_rating'], 'D: flagged low_rating';

  -- E. the rider sees their own score
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_r, 'role', 'authenticated')::text, true);
  assert (public.my_rider_rating() ->> 'count')::int = 10, 'E: own score';

  raise exception 'ALL_TESTS_PASSED';
end $$;
