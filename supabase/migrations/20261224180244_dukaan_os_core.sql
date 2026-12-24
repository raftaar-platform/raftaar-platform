-- T-570 (ADR 0045): Dukaan OS core — a shop's own items and stock, kept offline on the phone and
-- synced as events. This is the shop's own book-keeping: no Raftaar money, no parcel rules.
--   * One shop per owner for the MVP; staff join later (T-573). A seller owner may link the shop
--     to their seller account (for "Send by Raftaar" later, T-403).
--   * Stock moves are append-only and signed; current stock = sum of moves (may go negative
--     after offline sales on two phones — shown as "count it", never rejected).
--   * Item details are last-writer-wins by server time; the old values go to a history table.
--   * Every phone event has a client UUID; a repeat returns the first outcome (idempotent).
--   * Cost price is visible to the owner only.

create table public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references public.profiles (id) on delete restrict,
  name        text not null check (char_length(btrim(name)) between 2 and 80),
  city        text check (city is null or char_length(city) <= 60),
  phone       text check (phone is null or phone ~ '^\+92[0-9]{10}$'),
  seller_id   uuid references public.sellers (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.shop_members (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('owner', 'staff')),
  created_at  timestamptz not null default now(),
  primary key (shop_id, profile_id)
);
create index shop_members_profile on public.shop_members (profile_id);

create table public.shop_items (
  id                 uuid primary key,
  shop_id            uuid not null references public.shops (id) on delete cascade,
  name_ur            text check (name_ur is null or char_length(name_ur) <= 80),
  name_en            text check (name_en is null or char_length(name_en) <= 80),
  unit               text not null check (unit in ('piece', 'kg', 'litre', 'metre')),
  pieces_per_carton  int check (pieces_per_carton is null or pieces_per_carton between 2 and 10000),
  barcode            text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,40}$'),
  buy_price_minor    bigint check (buy_price_minor is null or buy_price_minor >= 0),
  sell_price_minor   bigint check (sell_price_minor is null or sell_price_minor >= 0),
  low_stock_level    numeric(12, 3) check (low_stock_level is null or low_stock_level >= 0),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (coalesce(btrim(name_ur), '') <> '' or coalesce(btrim(name_en), '') <> '')
);
create index shop_items_shop on public.shop_items (shop_id);

create table public.shop_item_variants (
  id                uuid primary key,
  item_id           uuid not null references public.shop_items (id) on delete cascade,
  shop_id           uuid not null references public.shops (id) on delete cascade,
  label             text not null check (char_length(btrim(label)) between 1 and 40),
  barcode           text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,40}$'),
  sell_price_minor  bigint check (sell_price_minor is null or sell_price_minor >= 0),
  created_at        timestamptz not null default now()
);
create index shop_item_variants_item on public.shop_item_variants (item_id);

create table public.shop_item_history (
  id          bigint generated always as identity primary key,
  item_id     uuid not null references public.shop_items (id) on delete cascade,
  changed_by  uuid references public.profiles (id),
  changed_at  timestamptz not null default now(),
  old_values  jsonb not null
);

create table public.shop_stock_moves (
  id                 uuid primary key,  -- the phone's event id (idempotent)
  shop_id            uuid not null references public.shops (id) on delete cascade,
  item_id            uuid not null references public.shop_items (id) on delete restrict,
  variant_id         uuid references public.shop_item_variants (id) on delete restrict,
  qty                numeric(12, 3) not null check (qty <> 0),
  reason             text not null check (reason in ('opening', 'purchase', 'sale', 'sale_return', 'adjustment', 'damaged')),
  note               text check (note is null or char_length(note) <= 200),
  client_created_at  timestamptz not null,
  created_by         uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  check ((reason in ('opening', 'purchase', 'sale_return') and qty > 0)
      or (reason in ('sale', 'damaged') and qty < 0)
      or reason = 'adjustment')
);
create index shop_stock_moves_item on public.shop_stock_moves (shop_id, item_id);

create function private.shop_moves_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'APPEND_ONLY';
end $$;
create trigger shop_stock_moves_append_only before update or delete on public.shop_stock_moves
  for each row execute function private.shop_moves_append_only();

-- Every event a phone sent, with its outcome, so a resend gets the same answer.
create table public.shop_sync_events (
  client_event_id  uuid primary key,
  shop_id          uuid not null references public.shops (id) on delete cascade,
  event_type       text not null,
  status           text not null check (status in ('APPLIED', 'REJECTED')),
  error            text,
  received_at      timestamptz not null default now()
);

-- Nobody reads or writes these tables directly: only through the functions below.
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.shop_items enable row level security;
alter table public.shop_item_variants enable row level security;
alter table public.shop_item_history enable row level security;
alter table public.shop_stock_moves enable row level security;
alter table public.shop_sync_events enable row level security;
revoke all on public.shops, public.shop_members, public.shop_items, public.shop_item_variants,
  public.shop_item_history, public.shop_stock_moves, public.shop_sync_events from anon, authenticated;

create function private.my_shop_role(p_shop uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.shop_members where shop_id = p_shop and profile_id = (select auth.uid())
$$;

create function private.my_shop_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select shop_id from public.shop_members where profile_id = (select auth.uid())
  order by (role = 'owner') desc, created_at limit 1
$$;

-- Owner: open the shop (once). Optionally link a seller account the caller owns.
create function public.create_my_shop(p_name text, p_city text default null, p_phone text default null,
                                      p_seller uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); sid uuid;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if exists (select 1 from public.shops where owner_id = uid) then raise exception 'SHOP_EXISTS'; end if;
  if p_seller is not null and not private.is_seller_owner(p_seller) then raise exception 'NOT_SELLER_OWNER'; end if;
  insert into public.shops (owner_id, name, city, phone, seller_id)
  values (uid, btrim(p_name), nullif(btrim(coalesce(p_city, '')), ''), nullif(btrim(coalesce(p_phone, '')), ''), p_seller)
  returning id into sid;
  insert into public.shop_members (shop_id, profile_id, role) values (sid, uid, 'owner');
  return sid;
end $$;

-- Member: the shop, its items with variants and current stock. Cost price for the owner only.
create function public.my_shop() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sid uuid := private.my_shop_id(); r text; j jsonb;
begin
  if sid is null then return null; end if;
  r := private.my_shop_role(sid);
  select jsonb_build_object(
    'shop', jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'phone', s.phone,
                               'seller_linked', s.seller_id is not null, 'role', r),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name_ur', i.name_ur, 'name_en', i.name_en, 'unit', i.unit,
        'pieces_per_carton', i.pieces_per_carton, 'barcode', i.barcode,
        'buy_price_minor', case when r = 'owner' then i.buy_price_minor end,
        'sell_price_minor', i.sell_price_minor, 'low_stock_level', i.low_stock_level,
        'stock', coalesce((select sum(m.qty) from public.shop_stock_moves m where m.item_id = i.id), 0),
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
            'id', v.id, 'label', v.label, 'barcode', v.barcode, 'sell_price_minor', v.sell_price_minor,
            'stock', coalesce((select sum(m.qty) from public.shop_stock_moves m where m.variant_id = v.id), 0))
            order by v.created_at) from public.shop_item_variants v where v.item_id = i.id), '[]'::jsonb))
        order by coalesce(i.name_ur, i.name_en))
      from public.shop_items i where i.shop_id = s.id), '[]'::jsonb))
  into j from public.shops s where s.id = sid;
  return j;
end $$;

-- Apply one phone event. Returns null when applied, or an error code.
create function private.shop_apply_event(p_shop uuid, p_role text, e jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb := e -> 'payload'; t text := e ->> 'event_type'; iid uuid; vid uuid; old public.shop_items;
  q numeric; v jsonb; reason text;
begin
  if t = 'item_upserted' then
    iid := (p ->> 'item_id')::uuid;
    select * into old from public.shop_items where id = iid;
    if found and old.shop_id <> p_shop then return 'NOT_YOUR_ITEM'; end if;
    if found then
      insert into public.shop_item_history (item_id, changed_by, old_values)
      values (iid, (select auth.uid()), to_jsonb(old) - 'shop_id' - 'created_at');
      update public.shop_items set
        name_ur = nullif(btrim(p ->> 'name_ur'), ''), name_en = nullif(btrim(p ->> 'name_en'), ''),
        unit = p ->> 'unit', pieces_per_carton = (p ->> 'pieces_per_carton')::int,
        barcode = nullif(btrim(p ->> 'barcode'), ''),
        buy_price_minor = case when p_role = 'owner' then (p ->> 'buy_price_minor')::bigint else old.buy_price_minor end,
        sell_price_minor = (p ->> 'sell_price_minor')::bigint,
        low_stock_level = (p ->> 'low_stock_level')::numeric, updated_at = now()
      where id = iid;
    else
      insert into public.shop_items (id, shop_id, name_ur, name_en, unit, pieces_per_carton, barcode,
                                     buy_price_minor, sell_price_minor, low_stock_level)
      values (iid, p_shop, nullif(btrim(p ->> 'name_ur'), ''), nullif(btrim(p ->> 'name_en'), ''), p ->> 'unit',
              (p ->> 'pieces_per_carton')::int, nullif(btrim(p ->> 'barcode'), ''),
              case when p_role = 'owner' then (p ->> 'buy_price_minor')::bigint end,
              (p ->> 'sell_price_minor')::bigint, (p ->> 'low_stock_level')::numeric);
    end if;
    for v in select * from jsonb_array_elements(coalesce(p -> 'variants', '[]'::jsonb)) loop
      vid := (v ->> 'id')::uuid;
      if exists (select 1 from public.shop_item_variants where id = vid and item_id <> iid) then
        return 'NOT_YOUR_VARIANT';
      end if;
      insert into public.shop_item_variants (id, item_id, shop_id, label, barcode, sell_price_minor)
      values (vid, iid, p_shop, btrim(v ->> 'label'), nullif(btrim(v ->> 'barcode'), ''), (v ->> 'sell_price_minor')::bigint)
      on conflict (id) do update set label = excluded.label, barcode = excluded.barcode,
                                     sell_price_minor = excluded.sell_price_minor;
    end loop;
    return null;
  elsif t = 'stock_moved' then
    iid := (p ->> 'item_id')::uuid;
    vid := nullif(p ->> 'variant_id', '')::uuid;
    q := (p ->> 'qty')::numeric;
    reason := p ->> 'reason';
    if not exists (select 1 from public.shop_items where id = iid and shop_id = p_shop) then return 'NOT_YOUR_ITEM'; end if;
    if vid is not null and not exists (select 1 from public.shop_item_variants where id = vid and item_id = iid) then
      return 'NOT_YOUR_VARIANT';
    end if;
    if q is null or q = 0 or abs(q) > 1000000 then return 'BAD_QTY'; end if;
    if (select unit from public.shop_items where id = iid) = 'piece' and q <> trunc(q) then return 'BAD_QTY'; end if;
    insert into public.shop_stock_moves (id, shop_id, item_id, variant_id, qty, reason, note, client_created_at, created_by)
    values ((e ->> 'client_event_id')::uuid, p_shop, iid, vid, q, reason, nullif(btrim(p ->> 'note'), ''),
            (e ->> 'client_created_at')::timestamptz, (select auth.uid()));
    return null;
  end if;
  return 'UNKNOWN_EVENT';
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
       or invalid_datetime_format or datetime_field_overflow or unique_violation or foreign_key_violation then
    return 'INVALID';
end $$;

-- Member: send queued events (max 100, in order). Repeats return their first outcome.
create function public.shop_sync(p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := private.my_shop_id(); r text; e jsonb; id uuid; prev public.shop_sync_events; err text;
  out jsonb := '[]'::jsonb;
begin
  if sid is null then raise exception 'NO_SHOP'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 100 then raise exception 'BAD_EVENTS'; end if;
  r := private.my_shop_role(sid);
  for e in select * from jsonb_array_elements(p_events) loop
    begin
      id := (e ->> 'client_event_id')::uuid;
    exception when invalid_text_representation then
      continue;
    end;
    if id is null then continue; end if;
    select * into prev from public.shop_sync_events where client_event_id = id;
    if found then
      out := out || case when prev.shop_id = sid
        then jsonb_build_object('client_event_id', id, 'status', prev.status, 'error', prev.error)
        else jsonb_build_object('client_event_id', id, 'status', 'REJECTED', 'error', 'DUPLICATE_ID') end;
      continue;
    end if;
    err := private.shop_apply_event(sid, r, e);
    insert into public.shop_sync_events (client_event_id, shop_id, event_type, status, error)
    values (id, sid, coalesce(e ->> 'event_type', '?'), case when err is null then 'APPLIED' else 'REJECTED' end, err);
    out := out || jsonb_build_object('client_event_id', id,
                                     'status', case when err is null then 'APPLIED' else 'REJECTED' end, 'error', err);
  end loop;
  return out;
end $$;

revoke all on function private.my_shop_role(uuid), private.my_shop_id(), private.shop_apply_event(uuid, text, jsonb),
  private.shop_moves_append_only() from public, anon, authenticated;
revoke all on function public.create_my_shop(text, text, text, uuid), public.my_shop(), public.shop_sync(jsonb) from public, anon;
grant execute on function public.create_my_shop(text, text, text, uuid), public.my_shop(), public.shop_sync(jsonb) to authenticated;
