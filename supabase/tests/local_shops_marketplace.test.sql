-- T-568 local shops on the marketplace. A shopkeeper opens a shop, saves a profile with a photo,
-- lists products with 1–3 photos; admins check both; photos are public only once live; other
-- users see and change nothing; fulfilment listings (T-560) keep their shape and rules.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  o1 uuid := gen_random_uuid(); o2 uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  sid uuid; sid2 uuid; cat uuid; banned uuid; l uuid; r jsonb; t text; n int; failed boolean;
  p_shop text; p1 text; p2 text; p_other text;
begin
  insert into auth.users (id, email) values (o1, 'ls-o1@example.test'), (o2, 'ls-o2@example.test'),
    (ad, 'ls-ad@example.test');
  insert into public.profiles (id, full_name) values (o1, 'Ahmed'), (o2, 'Bilal'), (ad, 'LS Admin')
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (ad, 'admin');
  select id into cat from public.market_categories where slug = 'clothing';
  select id into banned from public.market_categories where slug = 'medicines';

  execute 'set local role authenticated';

  -- A. shopkeeper opens a shop (once) and uploads photos into the shop's own folder only
  perform set_config('request.jwt.claims', json_build_object('sub', o1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  sid := public.ensure_my_shop('Ahmed Cloth House', 'Rahim Yar Khan', '+923001234567');
  assert public.ensure_my_shop('Another name', null, null) = sid, 'A: one shop per owner';
  p_shop := sid::text || '/shop-1.jpg'; p1 := sid::text || '/photo-1.jpg'; p2 := sid::text || '/photo-2.jpg';
  insert into storage.objects (bucket_id, name) values ('shop-photos', p_shop), ('shop-photos', p1), ('shop-photos', p2);
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  sid2 := public.ensure_my_shop('Bilal Store', null, null);
  p_other := sid2::text || '/photo-1.jpg';
  failed := false;
  begin insert into storage.objects (bucket_id, name) values ('shop-photos', sid::text || '/sneaky.jpg');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: cannot upload into another shop folder';
  insert into storage.objects (bucket_id, name) values ('shop-photos', p_other);

  -- B. profile: photo required and must be the shop's own; first save goes to review
  perform set_config('request.jwt.claims', json_build_object('sub', o1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', '+923001234567', 'Shahi Bazaar', '10am-9pm', null, null, null, null, true, true) = 'photo', 'B: photo required';
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', '+923001234567', 'Shahi Bazaar', '10am-9pm', null, null, null, p_other, true, true) = 'photo', 'B: not another shop photo';
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', '0300', 'Shahi Bazaar', null, null, null, null, p_shop, true, true) = 'phone', 'B: phone format';
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', null, 'Shahi Bazaar', null, null, 28.4, null, p_shop, true, true) = 'pin', 'B: pin needs both';
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', '+923001234567', 'Shahi Bazaar', '10am-9pm', 'Ladies suits', 28.42, 70.30, p_shop, true, true) = 'review', 'B: in review';

  -- C. products: title, price and 1-3 own photos; Urdu titles stored as Urdu
  r := public.save_shop_listing(null, null, 'ab', null, 120000, true, array[p1], null, true);
  assert r ->> 'code' = 'title', 'C: title';
  r := public.save_shop_listing(null, null, 'لان کا سوٹ', null, 50, true, array[p1], null, true);
  assert r ->> 'code' = 'price', 'C: price';
  r := public.save_shop_listing(null, null, 'لان کا سوٹ', null, 250000, true, '{}', null, true);
  assert r ->> 'code' = 'photos', 'C: photo needed';
  r := public.save_shop_listing(null, null, 'لان کا سوٹ', null, 250000, true, array[p_other], null, true);
  assert r ->> 'code' = 'photos', 'C: not another shop photo';
  r := public.save_shop_listing(null, banned, 'لان کا سوٹ', null, 250000, true, array[p1], null, true);
  assert r ->> 'code' = 'category', 'C: banned category';
  r := public.save_shop_listing(null, null, 'لان کا سوٹ', 'تین پیس', 250000, true, array[p1, p2], null, true);
  assert r ->> 'code' = 'review', 'C: in review';
  l := (r ->> 'id')::uuid;
  assert (select title_ur from public.market_listings where id = l) = 'لان کا سوٹ', 'C: Urdu title';
  assert (select title_en from public.market_listings where id = l) is null, 'C: no English title';
  assert jsonb_array_length(public.my_shop_market() -> 'listings' -> 0 -> 'photos') = 2, 'C: two photos';
  failed := false;
  begin perform count(*) from public.market_listing_photos;
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'C: no direct read of photo rows';
  assert (select jsonb_array_length(public.my_shop_market() -> 'listings')) = 1, 'C: my listings';

  -- D. other users see and change nothing; anon sees no unchecked photo or shop
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.market_listings where id = l) = 0, 'D: isolation';
  assert public.set_market_listing_state(l, 'remove') = 'not_found', 'D: cannot remove';
  assert public.set_shop_listing_stock(l, false) = 'not_found', 'D: cannot change stock';
  r := public.save_shop_listing(l, null, 'Hijack', null, 100000, true, array[p_other], null, true);
  assert r ->> 'code' = 'not_found', 'D: cannot edit';
  assert (select count(*) from storage.objects where bucket_id = 'shop-photos' and name = p1) = 0, 'D: cannot read photo';
  execute 'set local role anon';
  assert public.market_shop_public(sid) is null, 'D: shop not public before check';
  assert (select count(*) from storage.objects where bucket_id = 'shop-photos' and name in (p_shop, p1)) = 0, 'D: photos private';
  execute 'set local role authenticated';

  -- E. admin (2FA) checks profile and product; then both are public with their photos
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.shop_profile_queue() q where q.shop_id = sid) = 1, 'E: profile queue';
  assert (select count(*) from public.market_listing_queue('review') q
           where q.id = l and q.source = 'shop' and q.shop_name = 'Ahmed Cloth House' and cardinality(q.photo_paths) = 2) = 1, 'E: listing queue';
  assert (select count(*) from storage.objects where bucket_id = 'shop-photos' and name = p1) = 1, 'E: admin reads photo';
  assert public.moderate_shop_profile(sid, 'reject', 'no') = 'reason', 'E: reason needed';
  assert public.moderate_shop_profile(sid, 'approve', null) = 'ok', 'E: profile live';
  assert public.moderate_market_listing(l, 'approve', null) = 'ok', 'E: listing live';
  execute 'set local role anon';
  assert public.market_shop_public(sid) ->> 'name' = 'Ahmed Cloth House', 'E: shop public';
  assert public.market_shop_public(sid) ->> 'phone' = '+923001234567', 'E: phone shown';
  assert jsonb_array_length(public.market_shop_public(sid) -> 'products') = 1, 'E: one product';
  assert (select count(*) from storage.objects where bucket_id = 'shop-photos' and name in (p_shop, p1, p2)) = 3, 'E: live photos public';
  assert (select count(*) from storage.objects where bucket_id = 'shop-photos' and name = p_other) = 0, 'E: other photo private';
  execute 'set local role authenticated';

  -- F. owner: stock toggle keeps it live; hours change keeps the profile live; photo change re-checks
  perform set_config('request.jwt.claims', json_build_object('sub', o1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.set_shop_listing_stock(l, false) = 'ok', 'F: out of stock';
  assert (select status from public.market_listings where id = l) = 'live', 'F: still live';
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', '+923001234567', 'Shahi Bazaar', '9am-10pm', 'Ladies suits', 28.42, 70.30, p_shop, false, false) = 'live', 'F: hours change stays live';
  execute 'set local role anon';
  assert public.market_shop_public(sid) ->> 'phone' is null, 'F: phone hidden when owner chooses';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', o1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.save_shop_profile('Ahmed Cloth House', 'Rahim Yar Khan', null, 'Shahi Bazaar', null, null, null, null, p1, true, true) = 'review', 'F: new photo re-checked';
  r := public.save_shop_listing(l, cat, 'Lawn suit 3 piece', null, 240000, true, array[p2], null, true);
  assert r ->> 'code' = 'review', 'F: edit re-checked';
  assert (select title_en from public.market_listings where id = l) = 'Lawn suit 3 piece', 'F: English title';
  assert public.set_market_listing_state(l, 'remove') = 'ok', 'F: removed';

  -- G. listing shape: a shop listing cannot carry fulfilment fields, and T-560 rows still need them
  execute 'reset role';
  failed := false;
  begin
    insert into public.market_listings (source, shop_id, seller_id, title_en, price_minor) values ('shop', sid, (select id from public.sellers limit 1), 'Bad row', 10000);
  exception when check_violation then failed := true; end;
  assert failed, 'G: shop listing with a seller refused';
  failed := false;
  begin
    insert into public.market_listings (title_en, price_minor) values ('Bad fulfilment row', 10000);
  exception when check_violation then failed := true; end;
  assert failed, 'G: fulfilment listing still needs seller, SKU, hub and category';
  raise exception 'ALL_TESTS_PASSED';
end $$;
