-- T-561 (ADR 0044, slice 3): public marketplace browse. Read-only functions for anyone (no sign-in)
-- that return only live listings in open categories at active hubs, with safe fields: titles,
-- descriptions, price, return days, the shop's business name, the hub's city and a stock hint
-- (in_stock / low / out). Never the seller's id, phone, address, SKU code, bin or exact stock.
-- No cart, no reservations and no money change in this slice.
-- Founder direction: listings will later also come from local shops (shop photo, area, products
-- with photos), not only fulfilment stock at our hubs. The public shape already carries that:
-- 'source' ('hub' today; 'local_shop' later), 'shop_photo' and 'area' (null until then), so the
-- browse pages will not need to change when local shops arrive (T-568/T-569).

-- Stock of a listing at its hub: units of the SKU in that hub's bins.
create function private.market_listing_qty(p_sku uuid, p_node uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.qty), 0)::int
    from public.fulfilment_stock s
    join public.fulfilment_bins b on b.id = s.bin_id
   where s.sku_id = p_sku and b.node_id = p_node and b.active;
$$;
revoke all on function private.market_listing_qty(uuid, uuid) from public, anon, authenticated;

create function private.market_stock_hint(p_qty int) returns text
language sql immutable set search_path = '' as $$
  select case when p_qty <= 0 then 'out' when p_qty <= 3 then 'low' else 'in_stock' end;
$$;

-- Cities a buyer can pick: active cities that have an active hub or outlet (where we deliver).
create function public.market_cities() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name), '[]'::jsonb)
    from public.cities c
   where c.active and exists (select 1 from public.nodes n where n.city_id = c.id and n.active);
$$;

-- Browse: in-stock live listings, same-city first, then newest. Optional category slug and text
-- search on English and Urdu titles. Page size capped at 60.
create function public.market_browse(
  p_city uuid, p_category text default null, p_q text default null,
  p_limit int default 48, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(left(trim(coalesce(p_q, '')), 60), '');
  v_limit int := least(greatest(coalesce(p_limit, 48), 1), 60);
  v_offset int := least(greatest(coalesce(p_offset, 0), 0), 1000);
  v_items jsonb;
begin
  select coalesce(jsonb_agg(x.j order by x.same_city desc, x.reviewed_at desc nulls last, x.id), '[]'::jsonb)
    into v_items
  from (
    select l.id, l.reviewed_at, (n.city_id = p_city) as same_city,
           jsonb_build_object(
             'id', l.id, 'title_en', l.title_en, 'title_ur', l.title_ur,
             'price_minor', l.price_minor, 'compare_at_minor', l.compare_at_minor,
             'category', cat.slug, 'from_city', c.name, 'same_city', n.city_id = p_city,
             'source', 'hub', 'shop', s.business_name, 'shop_photo', null, 'area', null,
             'stock', private.market_stock_hint(private.market_listing_qty(l.fulfilment_sku_id, l.node_id))
           ) as j
      from public.market_listings l
      join public.market_categories cat on cat.id = l.category_id and cat.active and not cat.banned
      join public.nodes n on n.id = l.node_id and n.active
      join public.cities c on c.id = n.city_id
      join public.sellers s on s.id = l.seller_id and s.status = 'active'
     where l.status = 'live'
       and (p_category is null or cat.slug = p_category)
       and (v_q is null or l.title_en ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%'
            or coalesce(l.title_ur, '') ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%')
       and private.market_listing_qty(l.fulfilment_sku_id, l.node_id) > 0
     order by (n.city_id = p_city) desc, l.reviewed_at desc nulls last, l.id
     limit v_limit offset v_offset
  ) x;

  return jsonb_build_object(
    'items', v_items,
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name_en', name_en, 'name_ur', name_ur) order by sort), '[]'::jsonb)
                     from public.market_categories where active and not banned)
  );
end $$;

-- Product page: one live listing (or null when it is not live, or its shop or hub is closed).
create function public.market_listing_public(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', l.id, 'title_en', l.title_en, 'title_ur', l.title_ur,
           'description_en', l.description_en, 'description_ur', l.description_ur,
           'price_minor', l.price_minor, 'compare_at_minor', l.compare_at_minor,
           'return_days', l.return_days,
           'category', jsonb_build_object('slug', cat.slug, 'name_en', cat.name_en, 'name_ur', cat.name_ur),
           'shop', s.business_name, 'from_city', c.name, 'from_city_id', c.id,
           'source', 'hub', 'shop_photo', null, 'area', null,
           'stock', private.market_stock_hint(private.market_listing_qty(l.fulfilment_sku_id, l.node_id)))
    from public.market_listings l
    join public.market_categories cat on cat.id = l.category_id and cat.active and not cat.banned
    join public.nodes n on n.id = l.node_id and n.active
    join public.cities c on c.id = n.city_id
    join public.sellers s on s.id = l.seller_id and s.status = 'active'
   where l.id = p_id and l.status = 'live';
$$;

revoke all on function public.market_cities(), public.market_browse(uuid, text, text, int, int),
  public.market_listing_public(uuid) from public;
grant execute on function public.market_cities(), public.market_browse(uuid, text, text, int, int),
  public.market_listing_public(uuid) to anon, authenticated;
