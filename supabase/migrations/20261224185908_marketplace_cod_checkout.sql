-- T-562 (ADR 0044, slice 4): marketplace cash-on-delivery checkout for listings held at our hubs.
-- One order = one seller at one hub = one parcel (multi-seller carts later).
--
-- What happens when a buyer places an order (all in one transaction, all or nothing):
--   1. every listing must be live, in an open category, at an active hub, from an active,
--      approved seller, and all from the same seller and hub;
--   2. the units are checked against stock at that hub less units held by open fulfilment orders
--      (the existing reservation rule, ADR 0036), with the stock rows locked;
--   3. the parcel is booked with the EXISTING booking rules (private.book_parcel_for, channel
--      'marketplace', seller = listing seller, account rates, the seller's COD limit);
--   4. a fulfilment order is created for the seller at that hub with the parcel's tracking number
--      as its reference, so hub staff pick, pack and attach that AWB exactly as today.
--
-- Money: no new rule. The buyer pays, on delivery, the item total plus the published delivery fee
-- of the booked quote (COD = items + delivery fee). As for every COD parcel today, the seller's
-- charges (delivery fee, COD fee, tax) come out of the COD remittance under the existing payout
-- rules. No commission, no prepaid, no refunds here: those need a founder decision and a
-- Product Specification Pack update first (ADR 0044).
--
-- Buyers do not sign in in this slice (phone OTP needs the SMS provider, T-005). Abuse limits:
-- per caller IP, per phone and per day, plus the seller's COD limit.

-- Shipping weight of one unit. Sellers cannot edit it yet (follow-up to T-560); 500 g until they do.
alter table public.market_listings
  add column weight_g int not null default 500 check (weight_g between 1 and 30000);
comment on column public.market_listings.weight_g is
  'Shipping weight of one unit in grams (T-562). Used to quote and book marketplace orders.';

create table public.market_orders (
  id                  uuid primary key default gen_random_uuid(),
  order_no            bigint generated always as identity,
  ref                 text generated always as ('RXM-' || lpad(order_no::text, 6, '0')) stored unique,
  seller_id           uuid not null references public.sellers (id),
  node_id             uuid not null references public.nodes (id),
  buyer_name          text not null check (length(trim(buyer_name)) between 2 and 80),
  buyer_phone         text not null check (buyer_phone ~ '^\+923[0-9]{9}$'),
  buyer_address       text not null check (length(trim(buyer_address)) between 8 and 300),
  buyer_city_id       uuid not null references public.cities (id),
  items_minor         bigint not null check (items_minor > 0),
  delivery_fee_minor  bigint not null check (delivery_fee_minor >= 0),
  cod_minor           bigint not null check (cod_minor = items_minor + delivery_fee_minor),
  payment             text not null default 'COD' check (payment = 'COD'),
  status              text not null default 'PLACED' check (status in ('PLACED', 'CANCELLED', 'COMPLETED')),
  parcel_id           uuid not null references public.parcels (id),
  fulfilment_order_id uuid not null references public.fulfilment_orders (id),
  checkout_key        text not null unique check (checkout_key ~ '^[A-Za-z0-9-]{8,60}$'),
  created_at          timestamptz not null default now()
);
comment on table public.market_orders is
  'Marketplace order (T-562): one seller, one hub, one parcel. COD only; COD = items + delivery fee.';
create index market_orders_seller on public.market_orders (seller_id, created_at desc);
create index market_orders_phone on public.market_orders (buyer_phone, created_at desc);
create index market_orders_node on public.market_orders (node_id);
create index market_orders_city on public.market_orders (buyer_city_id);
create index market_orders_parcel on public.market_orders (parcel_id);
create index market_orders_fulfilment on public.market_orders (fulfilment_order_id);

create table public.market_order_lines (
  order_id         uuid not null references public.market_orders (id),
  listing_id       uuid not null references public.market_listings (id),
  sku_id           uuid not null references public.fulfilment_skus (id),
  title            text not null,
  qty              int not null check (qty between 1 and 20),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  primary key (order_id, listing_id)
);
create index market_order_lines_listing on public.market_order_lines (listing_id);
create index market_order_lines_sku on public.market_order_lines (sku_id);

alter table public.market_orders enable row level security;
alter table public.market_order_lines enable row level security;
-- Sellers read their own orders; admins read all. Buyers get their reference at checkout only.
create policy morders_read on public.market_orders for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin()));
create policy mlines_read on public.market_order_lines for select to authenticated using (
  order_id in (select id from public.market_orders));
grant select on public.market_orders, public.market_order_lines to authenticated;

-- Shared checks for quote and order. p_lines = [{"listing": uuid, "qty": int}, ...].
-- Returns the seller, hub, lines with prices and the quote, or {"error": CODE}.
create function private.market_cart(p_lines jsonb, p_city uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l jsonb; v_id uuid; v_qty int; rec record;
  v_seller uuid; v_node uuid; v_items bigint := 0; v_weight int := 0;
  out_lines jsonb := '[]'::jsonb; sel public.sellers%rowtype; dest_country char(2);
  svc public.service_type; q jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'LINES');
  end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    begin
      v_id := (l ->> 'listing')::uuid; v_qty := (l ->> 'qty')::int;
    exception when others then return jsonb_build_object('error', 'LINES');
    end;
    if v_id is null or v_qty is null or v_qty not between 1 and 20 then
      return jsonb_build_object('error', 'LINES');
    end if;
    if out_lines @> jsonb_build_array(jsonb_build_object('listing', v_id)) then
      return jsonb_build_object('error', 'LINES');
    end if;
    select li.id, li.seller_id, li.node_id, li.fulfilment_sku_id, li.title_en, li.price_minor, li.weight_g
      into rec
      from public.market_listings li
      join public.market_categories cat on cat.id = li.category_id and cat.active and not cat.banned
      join public.nodes n on n.id = li.node_id and n.active
      join public.sellers s on s.id = li.seller_id and s.status = 'active' and s.kyc_status = 'approved'
     where li.id = v_id and li.status = 'live' and li.fulfilment_sku_id is not null;
    if rec.id is null then return jsonb_build_object('error', 'NOT_AVAILABLE'); end if;
    if v_seller is null then v_seller := rec.seller_id; v_node := rec.node_id;
    elsif v_seller <> rec.seller_id or v_node <> rec.node_id then
      return jsonb_build_object('error', 'ONE_SHOP');
    end if;
    v_items := v_items + rec.price_minor * v_qty;
    v_weight := v_weight + rec.weight_g * v_qty;
    out_lines := out_lines || jsonb_build_array(jsonb_build_object(
      'listing', rec.id, 'sku', rec.fulfilment_sku_id, 'title', rec.title_en, 'qty', v_qty,
      'unit_price_minor', rec.price_minor));
  end loop;
  if v_weight > 100000 then return jsonb_build_object('error', 'TOO_HEAVY'); end if;

  -- Same quote the booking will make: the seller's pickup city to the buyer's city, account rates.
  select * into sel from public.sellers where id = v_seller;
  select country_code into dest_country from public.cities where id = p_city and active;
  if dest_country is null then return jsonb_build_object('error', 'CITY'); end if;
  if dest_country <> sel.country_code then return jsonb_build_object('error', 'CITY'); end if;
  svc := case when p_city = sel.pickup_city_id then 'intra_city' else 'inter_city' end;
  begin
    q := private.quote(sel.country_code, svc, sel.pickup_city_id, p_city, v_weight, v_items, 0, null, 'account');
  exception when no_data_found then return jsonb_build_object('error', 'NO_RATE');
  end;
  return jsonb_build_object(
    'seller', v_seller, 'node', v_node, 'lines', out_lines, 'weight_g', v_weight,
    'items_minor', v_items, 'delivery_fee_minor', (q ->> 'delivery_fee_minor')::bigint,
    'cod_minor', v_items + (q ->> 'delivery_fee_minor')::bigint, 'service', svc);
end $$;
revoke all on function private.market_cart(jsonb, uuid) from public, anon, authenticated;

-- Buyer: price a cart for a city before ordering (no stock is held).
create function public.market_quote(p_lines jsonb, p_city uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c jsonb := private.market_cart(p_lines, p_city);
begin
  if c ? 'error' then return jsonb_build_object('ok', false, 'error', c ->> 'error'); end if;
  return jsonb_build_object('ok', true, 'items_minor', c -> 'items_minor',
    'delivery_fee_minor', c -> 'delivery_fee_minor', 'cod_minor', c -> 'cod_minor',
    'same_city', c ->> 'service' = 'intra_city');
end $$;

-- Buyer: place a COD order. p_key is a client-made id, so a retry returns the same order.
create function public.market_place_order(
  p_lines jsonb, p_name text, p_phone text, p_address text, p_city uuid, p_key text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  caller text := coalesce(hdrs ->> 'cf-connecting-ip', split_part(hdrs ->> 'x-forwarded-for', ',', 1), 'unknown');
  v_phone text := private.pk_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := btrim(coalesce(p_address, ''));
  c jsonb; l jsonb; onhand int; booked jsonb; fo uuid; mo public.market_orders%rowtype;
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9-]{8,60}$' then return jsonb_build_object('ok', false, 'error', 'KEY'); end if;
  select * into mo from public.market_orders where checkout_key = p_key;
  if mo.id is not null then
    return jsonb_build_object('ok', true, 'repeat', true, 'ref', mo.ref,
      'awb', (select awb from public.parcels where id = mo.parcel_id), 'cod_minor', mo.cod_minor);
  end if;

  if not private.track_hit('mkt-order-caller:' || md5(caller), 30) then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;
  if length(v_name) not between 2 and 80 then return jsonb_build_object('ok', false, 'error', 'NAME'); end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'PHONE'); end if;
  if length(v_address) not between 8 and 300 then return jsonb_build_object('ok', false, 'error', 'ADDRESS'); end if;
  if not private.track_hit('mkt-order-phone:' || v_phone, 3)
     or (select count(*) from public.market_orders o
          where o.buyer_phone = v_phone and o.status = 'PLACED' and o.created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;

  c := private.market_cart(p_lines, p_city);
  if c ? 'error' then return jsonb_build_object('ok', false, 'error', c ->> 'error'); end if;

  -- Stock: lock this SKU's rows at the hub, then on hand less units held by open orders.
  for l in select * from jsonb_array_elements(c -> 'lines') loop
    perform 1 from public.fulfilment_stock st join public.fulfilment_bins b on b.id = st.bin_id
     where st.sku_id = (l ->> 'sku')::uuid and b.node_id = (c ->> 'node')::uuid and b.active
       for update of st;
    onhand := private.market_listing_qty((l ->> 'sku')::uuid, (c ->> 'node')::uuid);
    if onhand - private.fulfilment_reserved((l ->> 'sku')::uuid) < (l ->> 'qty')::int then
      return jsonb_build_object('ok', false, 'error', 'NOT_ENOUGH_STOCK', 'listing', l ->> 'listing');
    end if;
  end loop;

  -- Book with the existing rules (seller COD limit, quote frozen on the parcel).
  begin
    booked := private.book_parcel_for((c ->> 'seller')::uuid, v_name, v_phone, v_address, p_city,
      (c ->> 'weight_g')::int, (c ->> 'cod_minor')::bigint, (c ->> 'items_minor')::bigint,
      'mkt-' || p_key, null, 'marketplace');
  exception when check_violation then
    if sqlerrm like 'COD_OVER_LIMIT%' then return jsonb_build_object('ok', false, 'error', 'COD_OVER_LIMIT'); end if;
    raise;
  end;
  if (booked ->> 'cod_minor')::bigint <> (c ->> 'cod_minor')::bigint
     or ((booked -> 'quote') ->> 'delivery_fee_minor')::bigint <> (c ->> 'delivery_fee_minor')::bigint then
    raise exception 'QUOTE_CHANGED' using errcode = 'check_violation';
  end if;

  insert into public.fulfilment_orders (seller_id, node_id, reference, packaging, created_by)
  values ((c ->> 'seller')::uuid, (c ->> 'node')::uuid, booked ->> 'awb', 'SELLER', (select auth.uid()))
  returning id into fo;
  insert into public.fulfilment_order_lines (order_id, sku_id, qty)
  select fo, (x ->> 'sku')::uuid, sum((x ->> 'qty')::int)
    from jsonb_array_elements(c -> 'lines') x group by (x ->> 'sku')::uuid;

  insert into public.market_orders (seller_id, node_id, buyer_name, buyer_phone, buyer_address, buyer_city_id,
      items_minor, delivery_fee_minor, cod_minor, parcel_id, fulfilment_order_id, checkout_key)
  values ((c ->> 'seller')::uuid, (c ->> 'node')::uuid, v_name, v_phone, v_address, p_city,
      (c ->> 'items_minor')::bigint, (c ->> 'delivery_fee_minor')::bigint, (c ->> 'cod_minor')::bigint,
      (booked ->> 'parcel_id')::uuid, fo, p_key)
  returning * into mo;
  insert into public.market_order_lines (order_id, listing_id, sku_id, title, qty, unit_price_minor)
  select mo.id, (x ->> 'listing')::uuid, (x ->> 'sku')::uuid, x ->> 'title', (x ->> 'qty')::int,
         (x ->> 'unit_price_minor')::bigint
    from jsonb_array_elements(c -> 'lines') x;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'market.order_placed', 'market_order', mo.id::text,
          jsonb_build_object('ref', mo.ref, 'awb', booked ->> 'awb', 'seller', mo.seller_id,
                             'items_minor', mo.items_minor, 'cod_minor', mo.cod_minor));

  return jsonb_build_object('ok', true, 'repeat', false, 'ref', mo.ref, 'awb', booked ->> 'awb',
    'items_minor', mo.items_minor, 'delivery_fee_minor', mo.delivery_fee_minor, 'cod_minor', mo.cod_minor);
end $$;

-- Seller: their marketplace orders (newest 100), to see what was ordered and the parcel.
create function public.my_market_orders(p_seller uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
    select o.created_at, jsonb_build_object(
      'ref', o.ref, 'awb', p.awb, 'state', p.state, 'buyer_city', ci.name,
      'items_minor', o.items_minor, 'cod_minor', o.cod_minor, 'status', o.status, 'created_at', o.created_at,
      'lines', (select jsonb_agg(jsonb_build_object('title', ol.title, 'qty', ol.qty)) from public.market_order_lines ol where ol.order_id = o.id)
    ) as j
      from public.market_orders o
      join public.parcels p on p.id = o.parcel_id
      join public.cities ci on ci.id = o.buyer_city_id
     where o.seller_id = p_seller
     order by o.created_at desc limit 100) x), '[]'::jsonb);
end $$;

revoke all on function public.market_quote(jsonb, uuid),
  public.market_place_order(jsonb, text, text, text, uuid, text), public.my_market_orders(uuid) from public;
grant execute on function public.market_quote(jsonb, uuid),
  public.market_place_order(jsonb, text, text, text, uuid, text) to anon, authenticated;
grant execute on function public.my_market_orders(uuid) to authenticated;
