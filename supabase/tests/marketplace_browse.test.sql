-- T-561: public marketplace browse. Anyone sees only live, in-stock listings in open categories,
-- same-city first, with safe fields only; drafts, paused listings and suspended shops stay hidden.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  isb uuid; city uuid; other_city uuid; sel uuid; bin uuid; sku uuid; sku2 uuid; sku3 uuid; cat uuid;
  l1 uuid; l2 uuid; l3 uuid; r jsonb; p jsonb;
begin
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  select id into other_city from public.cities where id <> city and active limit 1;
  update public.nodes set active = true where id = isb;  -- fresh databases start with sites closed
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Ahmed Store', 'active', 'approved', city) returning id into sel;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'TSHIRT-M', 'Cotton T-shirt M') returning id into sku;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'MUG', 'Mug') returning id into sku2;
  insert into public.fulfilment_skus (seller_id, code, name) values (sel, 'CAP', 'Cap') returning id into sku3;
  insert into public.fulfilment_bins (node_id, code, seller_id) values (isb, 'MB-01', sel) returning id into bin;
  insert into public.fulfilment_stock (sku_id, bin_id, qty) values (sku, bin, 12), (sku2, bin, 2), (sku3, bin, 0);
  select id into cat from public.market_categories where slug = 'clothing';
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, title_ur, price_minor, status, reviewed_at)
    values (sel, sku, isb, cat, 'Cotton T-shirt', 'سوتی ٹی شرٹ', 99900, 'live', now()) returning id into l1;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status)
    values (sel, sku2, isb, cat, 'Steel mug', 50000, 'review') returning id into l2;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, price_minor, status, reviewed_at)
    values (sel, sku3, isb, cat, 'Sun cap', 30000, 'live', now()) returning id into l3;

  execute 'set local role anon';
  -- A. cities and categories
  assert jsonb_array_length(public.market_cities()) >= 1, 'A: cities';
  r := public.market_browse(city);
  assert jsonb_array_length(r -> 'categories') = 8, 'A: open categories only';
  -- B. only live and in stock (review listing and out-of-stock cap hidden)
  assert jsonb_array_length(r -> 'items') = 1, 'B: one visible item';
  assert r -> 'items' -> 0 ->> 'id' = l1::text and (r -> 'items' -> 0 ->> 'same_city')::boolean, 'B: same city';
  assert r -> 'items' -> 0 ->> 'stock' = 'in_stock', 'B: stock hint';
  assert not (r -> 'items' -> 0 ? 'seller_id') and not (r -> 'items' -> 0 ? 'qty'), 'B: no private fields';
  assert r -> 'items' -> 0 ->> 'source' = 'hub' and r -> 'items' -> 0 ->> 'shop' = 'Ahmed Store', 'B: source and shop';
  -- C. filters and search (English and Urdu), other city
  assert jsonb_array_length(public.market_browse(city, 'beauty') -> 'items') = 0, 'C: category filter';
  assert jsonb_array_length(public.market_browse(city, null, 'shirt') -> 'items') = 1, 'C: search en';
  assert jsonb_array_length(public.market_browse(city, null, 'ٹی شرٹ') -> 'items') = 1, 'C: search ur';
  assert jsonb_array_length(public.market_browse(city, null, '%') -> 'items') = 1, 'C: wildcard is literal-safe';
  assert not (public.market_browse(other_city) -> 'items' -> 0 ->> 'same_city')::boolean, 'C: other city';
  -- D. product page
  p := public.market_listing_public(l1);
  assert p ->> 'shop' = 'Ahmed Store' and p ->> 'stock' = 'in_stock' and (p ->> 'return_days')::int = 7, 'D: product';
  assert not (p ? 'seller_id') and not (p ? 'fulfilment_sku_id'), 'D: no private ids';
  assert public.market_listing_public(l2) is null, 'D: review listing hidden';
  assert public.market_listing_public(l3) ->> 'stock' = 'out', 'D: out of stock shown as out';
  -- E. paused listing and suspended shop disappear; anon cannot read tables directly
  execute 'reset role';
  update public.market_listings set status = 'paused' where id = l1;
  execute 'set local role anon';
  assert public.market_listing_public(l1) is null, 'E: paused hidden';
  execute 'reset role';
  update public.market_listings set status = 'live' where id = l1;
  update public.sellers set status = 'suspended' where id = sel;
  execute 'set local role anon';
  assert jsonb_array_length(public.market_browse(city) -> 'items') = 0, 'E: suspended shop hidden';
  begin perform 1 from public.market_listings limit 1; assert false, 'E: no direct table read';
  exception when insufficient_privilege then null; end;
  begin perform private.market_listing_qty(sku, isb); assert false, 'E: private helper';
  exception when insufficient_privilege then null; end;
  raise exception 'ALL_TESTS_PASSED';
end $$;
