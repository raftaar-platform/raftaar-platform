-- T-571 (ADR 0045): Dukaan OS sale bills and returns (credit notes). The shop's own book-keeping:
-- no Raftaar money, nothing posted to the money ledger, no parcel rules.
--   * Bills come from the phone as `bill_created` / `bill_returned` events through shop_sync, so
--     they work offline and a resend never doubles a bill (client UUIDs, idempotent).
--   * The bill number is made on the phone (4-letter device code + counter) and kept as printed;
--     it must be unique within the shop.
--   * The server recomputes every amount with the rules in packages/domain/src/dukaan-bill.ts
--     (integer paisa, each division rounded half away from zero) and refuses a bill whose
--     totals differ from the phone's (TOTALS_MISMATCH), so offline and server totals always match.
--   * Each bill line writes one stock move (sale: −qty, return: +qty), id = the line id.
--   * Bills, lines and moves are append-only. A return refunds by quantity (cumulative rule).

create table public.shop_bills (
  id                uuid primary key,  -- the phone's bill id
  shop_id           uuid not null references public.shops (id) on delete cascade,
  bill_no           text not null check (bill_no ~ '^[A-HJ-NP-Z2-9]{4}-[0-9]{1,6}$'),
  kind              text not null check (kind in ('sale', 'return')),
  original_bill_id  uuid references public.shop_bills (id) on delete restrict,
  payment_mode      text not null check (payment_mode in ('cash', 'wallet')),
  customer_name     text check (customer_name is null or char_length(customer_name) <= 80),
  customer_phone    text check (customer_phone is null or customer_phone ~ '^\+92[0-9]{10}$'),
  subtotal_minor    bigint not null check (subtotal_minor >= 0),
  discount_minor    bigint not null check (discount_minor >= 0 and discount_minor <= subtotal_minor),
  total_minor       bigint not null check (total_minor = subtotal_minor - discount_minor),
  client_created_at timestamptz not null,
  created_by        uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  unique (shop_id, bill_no),
  check ((kind = 'sale' and original_bill_id is null) or (kind = 'return' and original_bill_id is not null))
);
create index shop_bills_shop_time on public.shop_bills (shop_id, client_created_at desc);

create table public.shop_bill_lines (
  id                uuid primary key,  -- also the stock move id
  bill_id           uuid not null references public.shop_bills (id) on delete cascade,
  shop_id           uuid not null references public.shops (id) on delete cascade,
  line_no           int not null check (line_no between 1 and 50),
  item_id           uuid not null references public.shop_items (id) on delete restrict,
  variant_id        uuid references public.shop_item_variants (id) on delete restrict,
  name              text not null check (char_length(name) between 1 and 80),
  qty               numeric(12, 3) not null check (qty > 0),
  unit_price_minor  bigint not null check (unit_price_minor >= 0),
  discount_minor    bigint not null check (discount_minor >= 0),
  amount_minor      bigint not null check (amount_minor >= 0),
  original_line_id  uuid references public.shop_bill_lines (id) on delete restrict,
  unique (bill_id, line_no)
);
create index shop_bill_lines_original on public.shop_bill_lines (original_line_id) where original_line_id is not null;

create trigger shop_bills_append_only before update or delete on public.shop_bills
  for each row execute function private.shop_moves_append_only();
create trigger shop_bill_lines_append_only before update or delete on public.shop_bill_lines
  for each row execute function private.shop_moves_append_only();

alter table public.shop_bills enable row level security;
alter table public.shop_bill_lines enable row level security;
revoke all on public.shop_bills, public.shop_bill_lines from anon, authenticated;

-- round(a × b / c) half away from zero; the domain's mulDivRound for non-negative values.
create function private.shop_mul_div_round(a numeric, b numeric, c numeric) returns bigint
language sql immutable set search_path = '' as $$
  select round(a * b / c)::bigint
$$;

-- F(x) from dukaan-bill.ts: x returned units of a line, less their share of the bill discount.
create function private.shop_return_value(p_amount bigint, p_sold numeric, p_x numeric,
                                          p_subtotal bigint, p_discount bigint) returns bigint
language plpgsql immutable set search_path = '' as $$
declare g bigint;
begin
  g := private.shop_mul_div_round(p_amount, p_x, p_sold);
  if p_subtotal <= 0 or p_discount <= 0 then return g; end if;
  return g - private.shop_mul_div_round(g, p_discount, p_subtotal);
end $$;

-- Bills: validate everything first (an error code returns before any row is written), then insert.
create function private.shop_apply_bill(p_shop uuid, e jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb := e -> 'payload'; t text := e ->> 'event_type'; l jsonb;
  bid uuid := (p ->> 'bill_id')::uuid; bno text := p ->> 'bill_no';
  ob public.shop_bills; ol public.shop_bill_lines; itm public.shop_items;
  q numeric; pr bigint; d bigint; gross bigint; sub bigint := 0; bd bigint; refund bigint;
  done numeric; total bigint := 0; n int := 0; seen uuid[] := '{}'; phone text; mode text;
begin
  if jsonb_typeof(p -> 'lines') is distinct from 'array'
     or jsonb_array_length(p -> 'lines') not between 1 and 50 then
    return 'BAD_LINES';
  end if;
  if bno is null or bno !~ '^[A-HJ-NP-Z2-9]{4}-[0-9]{1,6}$' then return 'BAD_BILL_NO'; end if;
  if exists (select 1 from public.shop_bills where shop_id = p_shop and bill_no = bno) then
    return 'BILL_NO_USED';
  end if;

  if t = 'bill_created' then
    mode := coalesce(p ->> 'payment_mode', 'cash');
    if mode not in ('cash', 'wallet') then return 'BAD_PAYMENT'; end if;
    phone := nullif(btrim(coalesce(p ->> 'customer_phone', '')), '');
    if phone is not null and phone !~ '^\+92[0-9]{10}$' then return 'BAD_PHONE'; end if;
    -- pass 1: check and total
    for l in select * from jsonb_array_elements(p -> 'lines') loop
      select * into itm from public.shop_items where id = (l ->> 'item_id')::uuid and shop_id = p_shop;
      if not found then return 'NOT_YOUR_ITEM'; end if;
      if nullif(l ->> 'variant_id', '') is not null and not exists (
        select 1 from public.shop_item_variants where id = (l ->> 'variant_id')::uuid and item_id = itm.id) then
        return 'NOT_YOUR_VARIANT';
      end if;
      q := (l ->> 'qty')::numeric;
      if q is null or q <= 0 or q > 1000000 or q <> round(q, 3) then return 'BAD_QTY'; end if;
      if itm.unit = 'piece' and q <> trunc(q) then return 'BAD_QTY'; end if;
      pr := (l ->> 'unit_price_minor')::bigint;
      if pr is null or pr < 0 or pr > 1000000000 then return 'BAD_PRICE'; end if;
      d := coalesce((l ->> 'discount_minor')::bigint, 0);
      gross := private.shop_mul_div_round(q, pr, 1);
      if d < 0 or d > gross then return 'BAD_DISCOUNT'; end if;
      sub := sub + gross - d;
    end loop;
    bd := coalesce((p ->> 'discount_minor')::bigint, 0);
    if bd < 0 or bd > sub then return 'BAD_DISCOUNT'; end if;
    if (p ->> 'subtotal_minor')::bigint is distinct from sub
       or (p ->> 'total_minor')::bigint is distinct from sub - bd then
      return 'TOTALS_MISMATCH';
    end if;
    -- pass 2: write
    insert into public.shop_bills (id, shop_id, bill_no, kind, payment_mode, customer_name, customer_phone,
                                   subtotal_minor, discount_minor, total_minor, client_created_at, created_by)
    values (bid, p_shop, bno, 'sale', mode, nullif(btrim(coalesce(p ->> 'customer_name', '')), ''), phone,
            sub, bd, sub - bd, (e ->> 'client_created_at')::timestamptz, (select auth.uid()));
    for l in select * from jsonb_array_elements(p -> 'lines') loop
      n := n + 1;
      select * into itm from public.shop_items where id = (l ->> 'item_id')::uuid;
      q := (l ->> 'qty')::numeric; pr := (l ->> 'unit_price_minor')::bigint;
      d := coalesce((l ->> 'discount_minor')::bigint, 0);
      insert into public.shop_bill_lines (id, bill_id, shop_id, line_no, item_id, variant_id, name, qty,
                                          unit_price_minor, discount_minor, amount_minor)
      values ((l ->> 'line_id')::uuid, bid, p_shop, n, itm.id, nullif(l ->> 'variant_id', '')::uuid,
              left(coalesce(nullif(btrim(l ->> 'name'), ''), itm.name_ur, itm.name_en), 80), q, pr, d,
              private.shop_mul_div_round(q, pr, 1) - d);
      insert into public.shop_stock_moves (id, shop_id, item_id, variant_id, qty, reason, note, client_created_at, created_by)
      values ((l ->> 'line_id')::uuid, p_shop, itm.id, nullif(l ->> 'variant_id', '')::uuid, -q, 'sale',
              'bill ' || bno, (e ->> 'client_created_at')::timestamptz, (select auth.uid()));
    end loop;
    return null;

  elsif t = 'bill_returned' then
    select * into ob from public.shop_bills where id = (p ->> 'original_bill_id')::uuid and shop_id = p_shop;
    if not found or ob.kind <> 'sale' then return 'NO_BILL'; end if;
    -- pass 1
    for l in select * from jsonb_array_elements(p -> 'lines') loop
      select * into ol from public.shop_bill_lines where id = (l ->> 'original_line_id')::uuid and bill_id = ob.id;
      if not found then return 'NO_LINE'; end if;
      if ol.id = any (seen) then return 'BAD_LINES'; end if;
      seen := seen || ol.id;
      q := (l ->> 'qty')::numeric;
      if q is null or q <= 0 or q <> round(q, 3) then return 'BAD_QTY'; end if;
      select coalesce(sum(r.qty), 0) into done from public.shop_bill_lines r where r.original_line_id = ol.id;
      if done + q > ol.qty then return 'OVER_RETURN'; end if;
      refund := private.shop_return_value(ol.amount_minor, ol.qty, done + q, ob.subtotal_minor, ob.discount_minor)
              - private.shop_return_value(ol.amount_minor, ol.qty, done, ob.subtotal_minor, ob.discount_minor);
      if (l ->> 'amount_minor')::bigint is distinct from refund then return 'TOTALS_MISMATCH'; end if;
      total := total + refund;
    end loop;
    if (p ->> 'total_minor')::bigint is distinct from total then return 'TOTALS_MISMATCH'; end if;
    -- pass 2
    insert into public.shop_bills (id, shop_id, bill_no, kind, original_bill_id, payment_mode, customer_name,
                                   customer_phone, subtotal_minor, discount_minor, total_minor, client_created_at, created_by)
    values (bid, p_shop, bno, 'return', ob.id, ob.payment_mode, ob.customer_name, ob.customer_phone,
            total, 0, total, (e ->> 'client_created_at')::timestamptz, (select auth.uid()));
    for l in select * from jsonb_array_elements(p -> 'lines') loop
      n := n + 1;
      select * into ol from public.shop_bill_lines where id = (l ->> 'original_line_id')::uuid;
      q := (l ->> 'qty')::numeric;
      insert into public.shop_bill_lines (id, bill_id, shop_id, line_no, item_id, variant_id, name, qty,
                                          unit_price_minor, discount_minor, amount_minor, original_line_id)
      values ((l ->> 'line_id')::uuid, bid, p_shop, n, ol.item_id, ol.variant_id, ol.name, q,
              ol.unit_price_minor, 0, (l ->> 'amount_minor')::bigint, ol.id);
      insert into public.shop_stock_moves (id, shop_id, item_id, variant_id, qty, reason, note, client_created_at, created_by)
      values ((l ->> 'line_id')::uuid, p_shop, ol.item_id, ol.variant_id, q, 'sale_return',
              'return ' || bno || ' of ' || ob.bill_no, (e ->> 'client_created_at')::timestamptz, (select auth.uid()));
    end loop;
    return null;
  end if;
  return 'UNKNOWN_EVENT';
end $$;

-- T-570's event applier, now with bills. Same body for items and moves; bills go to shop_apply_bill.
-- Any unexpected error rolls this event's rows back (the exception block is a subtransaction).
create or replace function private.shop_apply_event(p_shop uuid, p_role text, e jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb := e -> 'payload'; t text := e ->> 'event_type'; iid uuid; vid uuid; old public.shop_items;
  q numeric; v jsonb; reason text;
begin
  if t in ('bill_created', 'bill_returned') then
    return private.shop_apply_bill(p_shop, e);
  elsif t = 'item_upserted' then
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

-- Member: the shop's bills of the last p_days (max 90, newest first, at most 200), with lines and
-- what is still returnable per line.
create function public.my_shop_bills(p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sid uuid := private.my_shop_id();
begin
  if sid is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'client_created_at' desc) from (
      select jsonb_build_object(
        'id', b.id, 'bill_no', b.bill_no, 'kind', b.kind, 'original_bill_id', b.original_bill_id,
        'payment_mode', b.payment_mode, 'customer_name', b.customer_name, 'customer_phone', b.customer_phone,
        'subtotal_minor', b.subtotal_minor, 'discount_minor', b.discount_minor, 'total_minor', b.total_minor,
        'client_created_at', b.client_created_at,
        'lines', (select jsonb_agg(jsonb_build_object(
            'id', l.id, 'item_id', l.item_id, 'variant_id', l.variant_id, 'name', l.name, 'qty', l.qty,
            'unit_price_minor', l.unit_price_minor, 'discount_minor', l.discount_minor,
            'amount_minor', l.amount_minor, 'original_line_id', l.original_line_id,
            'returned_qty', (select coalesce(sum(r.qty), 0) from public.shop_bill_lines r where r.original_line_id = l.id))
            order by l.line_no) from public.shop_bill_lines l where l.bill_id = b.id)) as x
      from public.shop_bills b
      where b.shop_id = sid and b.client_created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 90))
      order by b.client_created_at desc limit 200) s), '[]'::jsonb);
end $$;

revoke all on function private.shop_mul_div_round(numeric, numeric, numeric),
  private.shop_return_value(bigint, numeric, numeric, bigint, bigint),
  private.shop_apply_bill(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.my_shop_bills(int) from public, anon;
grant execute on function public.my_shop_bills(int) to authenticated;
