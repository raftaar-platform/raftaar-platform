-- T-560 (ADR 0044): marketplace catalogue. A seller lists only their own SKU at a hub where they
-- hold a bin; every save goes to review; only admins approve or reject; banned categories refused;
-- other sellers see nothing. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  ad uuid := gen_random_uuid(); su uuid := gen_random_uuid(); su2 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
  isb uuid; city uuid; sel uuid; sel2 uuid; bin uuid; sku uuid; sku2 uuid; cat uuid; banned uuid; l uuid; r text;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (ad, 'mc-ad@example.test'), (su, 'mc-s1@example.test'),
    (su2, 'mc-s2@example.test'), (st, 'mc-st@example.test');
  insert into public.profiles (id, full_name) values (ad, 'MC Admin'), (su, 'MC Seller'), (su2, 'MC Seller 2'), (st, 'MC Staff')
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Ahmed Store', 'active', 'approved', city) returning id into sel;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Other Store', 'active', 'approved', city) returning id into sel2;
  insert into public.role_assignments (profile_id, role) values (ad, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (st, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role, seller_id) values (su, 'seller_owner', sel), (su2, 'seller_owner', sel2);
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'TSHIRT-M', 'Cotton T-shirt M') returning id into sku;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel2, 'MUG', 'Mug') returning id into sku2;
  insert into public.fulfilment_bins (node_id, code, seller_id) values (isb, 'MC-01', sel) returning id into bin;
  select id into cat from public.market_categories where slug = 'clothing';
  select id into banned from public.market_categories where slug = 'medicines';

  execute 'set local role authenticated';
  -- A. seller saves a draft, then submits; rules enforced
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.market_categories where slug = 'medicines') = 0, 'A: banned category hidden';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt', 'سوتی ٹی شرٹ', 'Soft cotton', null, 99900, 129900, 7, false) = 'draft', 'A: draft';
  select id into l from public.market_listings where fulfilment_sku_id = sku;
  assert public.save_market_listing(sel, sku2, isb, cat, 'Mug', null, null, null, 50000, null, 7, true) = 'sku', 'A: not my sku';
  assert public.save_market_listing(sel, sku, (select id from public.nodes where id <> isb limit 1), cat, 'Cotton T-shirt', null, null, null, 99900, null, 7, true) = 'node', 'A: no bin at that hub';
  assert public.save_market_listing(sel, sku, isb, banned, 'Cotton T-shirt', null, null, null, 99900, null, 7, true) = 'category', 'A: banned';
  assert public.save_market_listing(sel, sku, isb, cat, 'ab', null, null, null, 99900, null, 7, true) = 'title', 'A: title';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt', null, null, null, 50, null, 7, true) = 'price', 'A: price';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt', null, null, null, 99900, 99900, 7, true) = 'compare_at', 'A: compare';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt', null, null, null, 99900, null, 45, true) = 'return_days', 'A: return days';
  assert public.set_market_listing_state(l, 'pause') = 'not_allowed', 'A: cannot pause a draft';
  assert public.set_market_listing_state(l, 'submit') = 'ok', 'A: submitted';
  assert (select status from public.market_listings where id = l) = 'review', 'A: in review';
  begin perform public.moderate_market_listing(l, 'approve', null); assert false, 'A: seller cannot approve';
  exception when insufficient_privilege then null; end;
  begin perform public.save_market_listing(sel2, sku2, isb, cat, 'Mug', null, null, null, 50000, null, 7, true); assert false, 'A: other seller';
  exception when insufficient_privilege then null; end;

  -- B. other seller and hub staff see nothing; no direct writes
  perform set_config('request.jwt.claims', json_build_object('sub', su2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.market_listings) = 0, 'B: isolation';
  assert public.set_market_listing_state(l, 'remove') = 'not_found', 'B: cannot touch';
  begin update public.market_listings set status = 'live'; assert false, 'B: no direct update';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin perform public.market_listing_queue('review'); assert false, 'B: staff not admin';
  exception when insufficient_privilege then null; end;

  -- C. admin needs 2FA; rejects with reason, seller fixes and resubmits, admin approves
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin perform public.market_listing_queue('review'); assert false, 'C: admin without 2FA';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.market_listing_queue('review') q where q.id = l and q.seller_name = 'Ahmed Store' and q.hub_code = 'ISB-HUB-01') = 1, 'C: queue';
  assert public.moderate_market_listing(l, 'reject', 'no') = 'reason', 'C: reason needed';
  assert public.moderate_market_listing(l, 'reject', 'Photo and title do not match') = 'ok', 'C: rejected';
  assert public.moderate_market_listing(l, 'approve', null) = 'not_in_review', 'C: only from review';
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select reject_reason from public.market_listings where id = l) = 'Photo and title do not match', 'C: seller sees reason';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt (M)', 'سوتی ٹی شرٹ', null, null, 99900, null, 7, true) = 'review', 'C: resubmitted';
  assert (select reject_reason from public.market_listings where id = l) is null, 'C: reason cleared';
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.moderate_market_listing(l, 'approve', null) = 'ok', 'C: approved';
  assert (select status from public.market_listings where id = l) = 'live', 'C: live';

  -- D. seller pauses, resumes; an edit goes back to review
  perform set_config('request.jwt.claims', json_build_object('sub', su, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert public.set_market_listing_state(l, 'pause') = 'ok' and public.set_market_listing_state(l, 'resume') = 'ok', 'D: pause/resume';
  assert public.save_market_listing(sel, sku, isb, cat, 'Cotton T-shirt (M)', null, null, null, 89900, null, 7, true) = 'review', 'D: edit re-checked';
  assert public.set_market_listing_state(l, 'remove') = 'ok', 'D: removed';
  assert (select status from public.market_listings where id = l) = 'removed', 'D: status removed';

  -- E. anonymous visitors read categories only
  execute 'set local role anon';
  assert (select count(*) from public.market_categories) = 8, 'E: 8 public categories';
  raise exception 'ALL_TESTS_PASSED';
end $$;
