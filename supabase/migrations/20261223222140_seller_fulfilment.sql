-- T-308: seller fulfilment at main hubs. ADR 0036. Price card approved by the founder 23 Dec 2026.
--   * Hub staff keep shelf bins (or pallets) and assign each to one seller while it holds stock.
--   * Sellers list their SKUs; hub staff receive stock into the seller's bins (counted, audited).
--   * Sellers raise fulfilment orders against stock they have; staff pick (stock leaves the bins,
--     all or nothing) and pack, linking the seller's booked parcel by AWB.
--   * Hub managers correct counts with a reason; every change is a stock move.
--   * fulfilment_month returns the raw counts; fees are worked out from the approved price card in
--     packages/domain (fulfilmentStatement). Nothing is posted to the ledger or deducted from COD
--     payouts here: that is a money-handling change waiting for the spec update and founder sign-off.

create table public.fulfilment_skus (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid not null references public.sellers (id),
  code        text not null check (code ~ '^[A-Za-z0-9._-]{1,40}$'),
  name        text not null check (length(trim(name)) between 2 and 120),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (seller_id, code)
);

create table public.fulfilment_bins (
  id          uuid primary key default gen_random_uuid(),
  node_id     uuid not null references public.nodes (id),
  code        text not null check (code ~ '^[A-Z0-9-]{2,20}$'),
  kind        text not null default 'BIN' check (kind in ('BIN', 'PALLET')),
  seller_id   uuid references public.sellers (id),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (node_id, code)
);

-- Who held which bin when: storage is charged from these.
create table public.fulfilment_bin_holds (
  id          bigint generated always as identity primary key,
  bin_id      uuid not null references public.fulfilment_bins (id),
  seller_id   uuid not null references public.sellers (id),
  started_on  date not null,
  ended_on    date,
  check (ended_on is null or ended_on >= started_on)
);
create unique index fulfilment_bin_holds_open on public.fulfilment_bin_holds (bin_id) where ended_on is null;

create table public.fulfilment_stock (
  sku_id  uuid not null references public.fulfilment_skus (id),
  bin_id  uuid not null references public.fulfilment_bins (id),
  qty     int not null check (qty >= 0),
  primary key (sku_id, bin_id)
);

create table public.fulfilment_orders (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid not null references public.sellers (id),
  node_id     uuid not null references public.nodes (id),
  reference   text not null check (reference ~ '^[A-Za-z0-9#._/-]{1,40}$'),
  packaging   text not null default 'SELLER' check (packaging in ('SELLER', 'FLYER_S', 'FLYER_L', 'BOX_S', 'BOX_M')),
  status      text not null default 'NEW' check (status in ('NEW', 'PICKED', 'PACKED', 'CANCELLED')),
  parcel_id   uuid references public.parcels (id),
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  picked_by   uuid references public.profiles (id),
  picked_at   timestamptz,
  packed_by   uuid references public.profiles (id),
  packed_at   timestamptz,
  unique (seller_id, reference),
  check (status <> 'PACKED' or parcel_id is not null)
);
create unique index fulfilment_orders_parcel on public.fulfilment_orders (parcel_id) where parcel_id is not null;

create table public.fulfilment_order_lines (
  order_id  uuid not null references public.fulfilment_orders (id),
  sku_id    uuid not null references public.fulfilment_skus (id),
  qty       int not null check (qty between 1 and 500),
  primary key (order_id, sku_id)
);

create table public.fulfilment_moves (
  id          bigint generated always as identity primary key,
  sku_id      uuid not null references public.fulfilment_skus (id),
  bin_id      uuid not null references public.fulfilment_bins (id),
  kind        text not null check (kind in ('RECEIVE', 'PICK', 'ADJUST', 'RETURN', 'CANCEL')),
  qty         int not null check (qty <> 0),
  order_id    uuid references public.fulfilment_orders (id),
  receipt_ref text,
  note        text check (note is null or length(note) <= 300),
  by_profile  uuid references public.profiles (id),
  at          timestamptz not null default now()
);
create index fulfilment_moves_sku on public.fulfilment_moves (sku_id, at);

alter table public.fulfilment_skus enable row level security;
alter table public.fulfilment_bins enable row level security;
alter table public.fulfilment_bin_holds enable row level security;
alter table public.fulfilment_stock enable row level security;
alter table public.fulfilment_orders enable row level security;
alter table public.fulfilment_order_lines enable row level security;
alter table public.fulfilment_moves enable row level security;

-- Staff at the node, admins and finance read; sellers read their own.
create function private.fulfilment_staff(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.works_at(p_node)
      or private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])
$$;
revoke all on function private.fulfilment_staff(uuid) from public, anon;
grant execute on function private.fulfilment_staff(uuid) to authenticated;

create policy fskus_read on public.fulfilment_skus for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or exists (select 1 from public.fulfilment_bins b where b.seller_id = fulfilment_skus.seller_id and private.fulfilment_staff(b.node_id))
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
create policy fbins_read on public.fulfilment_bins for select to authenticated using (
  private.fulfilment_staff(node_id) or seller_id in (select private.my_seller_ids()));
create policy fholds_read on public.fulfilment_bin_holds for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or bin_id in (select id from public.fulfilment_bins where private.fulfilment_staff(node_id)));
create policy fstock_read on public.fulfilment_stock for select to authenticated using (
  bin_id in (select id from public.fulfilment_bins));
create policy forders_read on public.fulfilment_orders for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or private.fulfilment_staff(node_id));
create policy flines_read on public.fulfilment_order_lines for select to authenticated using (
  order_id in (select id from public.fulfilment_orders));
create policy fmoves_read on public.fulfilment_moves for select to authenticated using (
  bin_id in (select id from public.fulfilment_bins));
grant select on public.fulfilment_skus, public.fulfilment_bins, public.fulfilment_bin_holds,
  public.fulfilment_stock, public.fulfilment_orders, public.fulfilment_order_lines,
  public.fulfilment_moves to authenticated;

create function private.require_node_staff(p_node uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.works_at(p_node) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
end $$;
revoke all on function private.require_node_staff(uuid) from public, anon;

-- Units of a SKU held by open (NEW) orders.
create function private.fulfilment_reserved(p_sku uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.qty), 0)::int from public.fulfilment_order_lines l
  join public.fulfilment_orders o on o.id = l.order_id
  where l.sku_id = p_sku and o.status = 'NEW'
$$;
revoke all on function private.fulfilment_reserved(uuid) from public, anon;

-- Seller: add or rename a SKU.
create function public.save_fulfilment_sku(p_seller uuid, p_code text, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  if p_code is null or p_code !~ '^[A-Za-z0-9._-]{1,40}$' then return 'code'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 120 then return 'name'; end if;
  insert into public.fulfilment_skus (seller_id, code, name) values (p_seller, p_code, trim(p_name))
  on conflict (seller_id, code) do update set name = excluded.name, active = true;
  return 'ok';
end $$;

-- Hub staff: add a bin or pallet place.
create function public.add_fulfilment_bin(p_node uuid, p_code text, p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_node_staff(p_node);
  if p_code is null or upper(p_code) !~ '^[A-Z0-9-]{2,20}$' then return 'code'; end if;
  if p_kind not in ('BIN', 'PALLET') then return 'kind'; end if;
  insert into public.fulfilment_bins (node_id, code, kind) values (p_node, upper(p_code), p_kind)
  on conflict (node_id, code) do nothing;
  if not found then return 'exists'; end if;
  return 'ok';
end $$;

-- Hub staff: give an empty bin to a seller, or free it when empty. Holds drive storage fees.
create function public.assign_fulfilment_bin(p_bin uuid, p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.fulfilment_bins;
begin
  select * into b from public.fulfilment_bins where id = p_bin for update;
  if not found then return 'not_found'; end if;
  perform private.require_node_staff(b.node_id);
  if exists (select 1 from public.fulfilment_stock where bin_id = b.id and qty > 0) then return 'not_empty'; end if;
  if p_seller is not null and not exists (select 1 from public.sellers where id = p_seller and status = 'active') then
    return 'seller';
  end if;
  if b.seller_id is not distinct from p_seller then return 'ok'; end if;
  update public.fulfilment_bin_holds set ended_on = greatest(started_on, current_date)
  where bin_id = b.id and ended_on is null;
  if p_seller is not null then
    insert into public.fulfilment_bin_holds (bin_id, seller_id, started_on) values (b.id, p_seller, current_date);
  end if;
  update public.fulfilment_bins set seller_id = p_seller where id = b.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'fulfilment.bin_assigned', 'fulfilment_bin', b.id::text, jsonb_build_object('seller_id', p_seller));
  return 'ok';
end $$;

-- Hub staff: receive counted units into a seller's bin (or restock a return).
create function public.receive_fulfilment_stock(p_bin uuid, p_sku uuid, p_qty int, p_ref text, p_is_return boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare b public.fulfilment_bins; s public.fulfilment_skus;
begin
  select * into b from public.fulfilment_bins where id = p_bin for update;
  if not found or not b.active then return 'not_found'; end if;
  perform private.require_node_staff(b.node_id);
  select * into s from public.fulfilment_skus where id = p_sku;
  if not found or not s.active then return 'sku'; end if;
  if b.seller_id is distinct from s.seller_id then return 'other_seller'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 10000 then return 'qty'; end if;
  if p_ref is null or length(trim(p_ref)) not between 1 and 40 then return 'reference'; end if;
  insert into public.fulfilment_stock (sku_id, bin_id, qty) values (s.id, b.id, p_qty)
  on conflict (sku_id, bin_id) do update set qty = public.fulfilment_stock.qty + excluded.qty;
  insert into public.fulfilment_moves (sku_id, bin_id, kind, qty, receipt_ref, by_profile)
  values (s.id, b.id, case when p_is_return then 'RETURN' else 'RECEIVE' end, p_qty, trim(p_ref), (select auth.uid()));
  return 'ok';
end $$;

-- Hub manager: set the counted quantity, with a reason.
create function public.adjust_fulfilment_stock(p_bin uuid, p_sku uuid, p_counted int, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.fulfilment_bins; cur int;
begin
  select * into b from public.fulfilment_bins where id = p_bin;
  if not found then return 'not_found'; end if;
  if not exists (select 1 from public.role_assignments ra where ra.profile_id = (select auth.uid())
                 and ra.revoked_at is null and ra.node_id = b.node_id and ra.role = 'hub_manager') then
    raise exception 'HUB_MANAGER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_counted is null or p_counted < 0 then return 'qty'; end if;
  if p_reason is null or length(trim(p_reason)) not between 5 and 300 then return 'reason'; end if;
  select qty into cur from public.fulfilment_stock where sku_id = p_sku and bin_id = b.id for update;
  if not found then return 'not_found'; end if;
  if cur = p_counted then return 'ok'; end if;
  update public.fulfilment_stock set qty = p_counted where sku_id = p_sku and bin_id = b.id;
  insert into public.fulfilment_moves (sku_id, bin_id, kind, qty, note, by_profile)
  values (p_sku, b.id, 'ADJUST', p_counted - cur, trim(p_reason), (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'fulfilment.stock_adjusted', 'fulfilment_bin', b.id::text,
          jsonb_build_object('sku_id', p_sku, 'from', cur, 'to', p_counted, 'reason', trim(p_reason)));
  return 'ok';
end $$;

-- Seller: order from stock at a hub. p_lines = [{"sku": uuid, "qty": int}, ...]
create function public.create_fulfilment_order(p_seller uuid, p_node uuid, p_reference text, p_packaging text, p_lines jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare o uuid; l jsonb; v_sku uuid; v_qty int; onhand int;
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  if p_reference is null or p_reference !~ '^[A-Za-z0-9#._/-]{1,40}$' then return 'reference'; end if;
  if p_packaging not in ('SELLER', 'FLYER_S', 'FLYER_L', 'BOX_S', 'BOX_M') then return 'packaging'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20 then return 'lines'; end if;
  if exists (select 1 from public.fulfilment_orders where seller_id = p_seller and reference = p_reference) then
    return 'duplicate';
  end if;
  insert into public.fulfilment_orders (seller_id, node_id, reference, packaging, created_by)
  values (p_seller, p_node, p_reference, p_packaging, (select auth.uid())) returning id into o;
  for l in select * from jsonb_array_elements(p_lines) loop
    begin
      v_sku := (l ->> 'sku')::uuid; v_qty := (l ->> 'qty')::int;
    exception when others then raise exception 'LINES' using errcode = 'check_violation';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 500
       or not exists (select 1 from public.fulfilment_skus where id = v_sku and seller_id = p_seller and active) then
      raise exception 'LINES' using errcode = 'check_violation';
    end if;
    -- lock this SKU's stock rows at the node so two orders cannot take the same units
    perform 1 from public.fulfilment_stock st join public.fulfilment_bins b on b.id = st.bin_id
    where st.sku_id = v_sku and b.node_id = p_node for update of st;
    select coalesce(sum(st.qty), 0) into onhand from public.fulfilment_stock st
    join public.fulfilment_bins b on b.id = st.bin_id where st.sku_id = v_sku and b.node_id = p_node;
    if onhand - private.fulfilment_reserved(v_sku) < v_qty then
      raise exception 'NOT_ENOUGH_STOCK' using errcode = 'check_violation';
    end if;
    insert into public.fulfilment_order_lines (order_id, sku_id, qty) values (o, v_sku, v_qty)
    on conflict (order_id, sku_id) do update set qty = public.fulfilment_order_lines.qty + excluded.qty;
  end loop;
  return 'ok';
exception
  when check_violation then
    if sqlerrm = 'NOT_ENOUGH_STOCK' then return 'not_enough_stock'; end if;
    return 'lines';
end $$;

-- Seller or hub staff: cancel an order not yet picked.
create function public.cancel_fulfilment_order(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.fulfilment_orders;
begin
  select * into o from public.fulfilment_orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  if o.seller_id not in (select private.my_seller_ids()) and not private.works_at(o.node_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  if o.status <> 'NEW' then return 'not_new'; end if;
  update public.fulfilment_orders set status = 'CANCELLED' where id = o.id;
  return 'ok';
end $$;

-- Hub staff: pick a whole order. Takes units from the seller's bins at the node, fullest bin last
-- so small bins empty first; all lines or nothing.
create function public.pick_fulfilment_order(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.fulfilment_orders; l public.fulfilment_order_lines; st record; need int; take int;
begin
  select * into o from public.fulfilment_orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  perform private.require_node_staff(o.node_id);
  if o.status <> 'NEW' then return 'not_new'; end if;
  for l in select * from public.fulfilment_order_lines where order_id = o.id loop
    need := l.qty;
    for st in select s.bin_id, s.qty from public.fulfilment_stock s join public.fulfilment_bins b on b.id = s.bin_id
              where s.sku_id = l.sku_id and b.node_id = o.node_id and s.qty > 0
              order by s.qty, b.code for update of s loop
      exit when need = 0;
      take := least(need, st.qty);
      update public.fulfilment_stock set qty = qty - take where sku_id = l.sku_id and bin_id = st.bin_id;
      insert into public.fulfilment_moves (sku_id, bin_id, kind, qty, order_id, by_profile)
      values (l.sku_id, st.bin_id, 'PICK', -take, o.id, (select auth.uid()));
      need := need - take;
    end loop;
    if need > 0 then raise exception 'SHORT_PICK' using errcode = 'check_violation'; end if;
  end loop;
  update public.fulfilment_orders set status = 'PICKED', picked_by = (select auth.uid()), picked_at = now() where id = o.id;
  return 'ok';
exception when check_violation then
  if sqlerrm = 'SHORT_PICK' then return 'short'; end if;
  raise;
end $$;

-- Hub staff: packed; tie the order to the seller's booked parcel.
create function public.pack_fulfilment_order(p_order uuid, p_awb text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.fulfilment_orders; p public.parcels;
begin
  select * into o from public.fulfilment_orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  perform private.require_node_staff(o.node_id);
  if o.status <> 'PICKED' then return 'not_picked'; end if;
  select * into p from public.parcels where awb = upper(trim(coalesce(p_awb, '')));
  if not found or p.seller_id <> o.seller_id then return 'awb'; end if;
  if p.state not in ('BOOKED', 'CONFIRMED') then return 'parcel_moved'; end if;
  if exists (select 1 from public.fulfilment_orders where parcel_id = p.id) then return 'awb_used'; end if;
  update public.fulfilment_orders set status = 'PACKED', parcel_id = p.id, packed_by = (select auth.uid()), packed_at = now()
  where id = o.id;
  return 'ok';
end $$;

-- Raw counts for one seller-month; fees come from the approved price card in packages/domain.
create function public.fulfilment_month(p_seller uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if not (p_seller in (select private.my_seller_ids())
          or private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'days_in_month', m1 - m0,
    'first_hold_on', (select min(started_on) from public.fulfilment_bin_holds where seller_id = p_seller),
    'receipts', coalesce((select jsonb_agg(u) from (
        select sum(mv.qty) as u from public.fulfilment_moves mv join public.fulfilment_skus s on s.id = mv.sku_id
        where s.seller_id = p_seller and mv.kind = 'RECEIVE' and mv.at >= m0 and mv.at < m1
        group by mv.receipt_ref, mv.at::date) r), '[]'::jsonb),
    'holds', coalesce((select jsonb_agg(jsonb_build_object('kind', b.kind,
        'days', least(coalesce(h.ended_on, current_date), m1 - 1) - greatest(h.started_on, m0) + 1))
      from public.fulfilment_bin_holds h join public.fulfilment_bins b on b.id = h.bin_id
      where h.seller_id = p_seller and h.started_on < m1 and coalesce(h.ended_on, current_date) >= m0), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('items', (select sum(qty) from public.fulfilment_order_lines where order_id = o.id),
        'packaging', o.packaging))
      from public.fulfilment_orders o where o.seller_id = p_seller and o.status = 'PACKED'
        and o.packed_at >= m0 and o.packed_at < m1), '[]'::jsonb),
    'returns', (select count(*) from public.fulfilment_moves mv join public.fulfilment_skus s on s.id = mv.sku_id
      where s.seller_id = p_seller and mv.kind = 'RETURN' and mv.at >= m0 and mv.at < m1));
end $$;

-- Hub staff: active sellers' names, to give a bin to one (sellers are otherwise private to admins).
create function public.fulfilment_sellers() returns table (id uuid, business_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.role_assignments ra where ra.profile_id = (select auth.uid())
                 and ra.revoked_at is null and ra.role in ('hub_manager', 'hub_staff')) then
    raise exception 'HUB_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return query select s.id, s.business_name from public.sellers s
    where s.status = 'active' and s.kyc_status = 'approved' order by s.business_name limit 500;
end $$;
revoke all on function public.fulfilment_sellers() from public, anon;
grant execute on function public.fulfilment_sellers() to authenticated;

revoke all on function public.save_fulfilment_sku(uuid, text, text), public.add_fulfilment_bin(uuid, text, text),
  public.assign_fulfilment_bin(uuid, uuid), public.receive_fulfilment_stock(uuid, uuid, int, text, boolean),
  public.adjust_fulfilment_stock(uuid, uuid, int, text), public.create_fulfilment_order(uuid, uuid, text, text, jsonb),
  public.cancel_fulfilment_order(uuid), public.pick_fulfilment_order(uuid), public.pack_fulfilment_order(uuid, text),
  public.fulfilment_month(uuid, date) from public, anon;
grant execute on function public.save_fulfilment_sku(uuid, text, text), public.add_fulfilment_bin(uuid, text, text),
  public.assign_fulfilment_bin(uuid, uuid), public.receive_fulfilment_stock(uuid, uuid, int, text, boolean),
  public.adjust_fulfilment_stock(uuid, uuid, int, text), public.create_fulfilment_order(uuid, uuid, text, text, jsonb),
  public.cancel_fulfilment_order(uuid), public.pick_fulfilment_order(uuid), public.pack_fulfilment_order(uuid, text),
  public.fulfilment_month(uuid, date) to authenticated;
