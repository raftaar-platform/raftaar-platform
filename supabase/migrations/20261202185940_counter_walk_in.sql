-- T-060: walk-in booking and payment at the counter (FL-27), per founder decisions of
-- 2 Dec 2026 (ADR 0012):
--   * walk-in customers (no seller account) send prepaid parcels only, no COD;
--   * payment is cash, or JazzCash / Easypaisa into the company wallet with the transaction ID;
--   * the fee is income once: at the counter (Dr NODE_CASH or COMPANY_BANK, Cr DELIVERY_REVENUE
--     and TAX_PAYABLE). At delivery a prepaid counter parcel posts nothing for the fee again.
-- Parcel state machine unchanged: BOOKED -> CONFIRMED -> PICKED at the counter (existing edges).

alter table public.sellers add column is_walk_in boolean not null default false;
create unique index sellers_one_walk_in_per_country on public.sellers (country_code) where is_walk_in;
insert into public.sellers (business_name, country_code, status, is_walk_in)
values ('Walk-in customers (counter)', 'PK', 'active', true);

alter table public.parcels
  add column sender_name  text check (sender_name is null or char_length(btrim(sender_name)) between 2 and 120),
  add column sender_phone text check (sender_phone is null or sender_phone ~ '^\+[1-9][0-9]{7,14}$'),
  add column prepaid_at_counter boolean not null default false;

alter table public.counter_transactions
  add column receipt_no bigint generated always as identity,
  add column wallet_provider text check (wallet_provider in ('jazzcash', 'easypaisa')),
  add column wallet_ref text check (wallet_ref is null or wallet_ref ~ '^[A-Za-z0-9-]{6,40}$'),
  add constraint wallet_details check (
    (method = 'wallet') = (wallet_provider is not null and wallet_ref is not null));
create unique index counter_tx_receipt_no on public.counter_transactions (receipt_no);
create unique index counter_tx_wallet_ref on public.counter_transactions (wallet_provider, wallet_ref)
  where wallet_ref is not null;

-- Delivery posting: a parcel paid at the counter already earned its fee; only COD (none for
-- walk-ins today) would remain. Otherwise unchanged.
create or replace function private.parcels_post_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rider_cash uuid;
  payable uuid;
  revenue uuid;
  tax_acc uuid;
  entries jsonb := '[]'::jsonb;
  extra bigint := coalesce((new.price_breakdown ->> 'cod_fee_minor')::bigint, 0)
                + coalesce((new.price_breakdown ->> 'insurance_minor')::bigint, 0);
  tax bigint := coalesce((new.price_breakdown ->> 'tax_minor')::bigint, 0);
begin
  payable := private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id);
  revenue := private.ledger_account('DELIVERY_REVENUE', new.currency);

  if new.cod_amount_minor > 0 then
    if new.assigned_rider_id is null then
      raise exception 'COD parcel % delivered without an assigned rider', new.awb
        using errcode = 'check_violation';
    end if;
    rider_cash := private.ledger_account('RIDER_CASH', new.currency, p_rider => new.assigned_rider_id);
    entries := entries
      || jsonb_build_object('account', rider_cash, 'amount', new.cod_amount_minor)
      || jsonb_build_object('account', payable, 'amount', -new.cod_amount_minor);
  end if;

  if not new.prepaid_at_counter then
    entries := entries
      || jsonb_build_object('account', payable, 'amount', new.delivery_fee_minor)
      || jsonb_build_object('account', revenue, 'amount', -new.delivery_fee_minor);
    if extra > 0 then
      entries := entries
        || jsonb_build_object('account', payable, 'amount', extra)
        || jsonb_build_object('account', revenue, 'amount', -extra);
    end if;
    if tax > 0 then
      tax_acc := private.ledger_account('TAX_PAYABLE', new.currency);
      entries := entries
        || jsonb_build_object('account', payable, 'amount', tax)
        || jsonb_build_object('account', tax_acc, 'amount', -tax);
    end if;
  end if;

  if jsonb_array_length(entries) > 0 then
    perform private.post_journal('parcel_delivered', new.currency, entries, new.id, new.awb,
      null, 'delivered:' || new.id::text);
  end if;
  return null;
end $$;

create or replace function private.parcels_buyer_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st public.email_settings;
  tok text;
  shop text;
begin
  select * into st from public.email_settings where id;
  -- Counter parcels are handed over and paid in person: no confirmation link (T-060).
  if new.receiver_email is null or new.booked_via = 'counter' or not coalesce(st.buyer_links_enabled, false) then
    return null;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.buyer_links (parcel_id, token_hash)
  values (new.id, private.identity_hash('buyer_link', tok));
  select business_name into shop from public.sellers where id = new.seller_id;
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', new.receiver_email, 'buyer_confirm', 'ur',
    jsonb_build_object('awb', new.awb, 'shop', shop, 'name', new.receiver_name,
      'cod', case when new.cod_amount_minor > 0
                  then new.currency || ' ' || to_char(new.cod_amount_minor / 100.0, 'FM999,999,990')
                  else '0' end,
      'link', st.app_url || '/c/' || tok),
    'buyer_confirm:' || new.id::text);
  return null;
end $$;

-- Book and take payment in one step. Staff of the counter's node only.
create function public.counter_book(
  p_node uuid, p_sender_name text, p_sender_phone text,
  p_receiver_name text, p_receiver_phone text, p_receiver_address text, p_receiver_city uuid,
  p_weight_g int, p_declared_minor bigint, p_method text, p_booking_key text,
  p_receiver_email text default null, p_wallet_provider text default null, p_wallet_ref text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  walk public.sellers;
  node_city uuid;
  dest_country char(2);
  svc public.service_type;
  q jsonb;
  total bigint;
  tax bigint;
  new_awb text;
  pid uuid;
  existing public.parcels;
  jid bigint;
  tx public.counter_transactions;
  dr uuid;
  cur char(3);
  ref text := nullif(upper(btrim(coalesce(p_wallet_ref, ''))), '');
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into walk from public.sellers s
  where s.is_walk_in and s.country_code = (select ci.country_code from public.nodes n join public.cities ci on ci.id = n.city_id where n.id = p_node);
  if not found then
    raise exception 'NO_WALK_IN_ACCOUNT' using errcode = 'check_violation';
  end if;
  if p_booking_key is null or p_booking_key !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into existing from public.parcels where seller_id = walk.id and booking_key = p_booking_key;
  if found then
    select * into tx from public.counter_transactions where parcel_id = existing.id;
    return jsonb_build_object('awb', existing.awb, 'repeat', true, 'receipt_no', tx.receipt_no,
      'total_minor', tx.amount_minor);
  end if;
  if p_method not in ('cash', 'wallet') then
    raise exception 'BAD_METHOD' using errcode = 'check_violation';
  end if;
  if p_method = 'wallet' and (p_wallet_provider not in ('jazzcash', 'easypaisa') or ref is null or ref !~ '^[A-Z0-9-]{6,40}$') then
    raise exception 'WALLET_DETAILS_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_sender_name, ''))) not between 2 and 120 or coalesce(p_sender_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'SENDER_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_weight_g is null or p_weight_g < 1 or p_weight_g > 100000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if coalesce(p_declared_minor, 0) < 0 then
    raise exception 'AMOUNT_NEGATIVE' using errcode = 'check_violation';
  end if;
  select n.city_id into node_city from public.nodes n where n.id = p_node;
  select country_code into dest_country from public.cities where id = p_receiver_city;
  if dest_country is null then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if dest_country <> walk.country_code then
    raise exception 'INTERNATIONAL_NOT_SUPPORTED' using errcode = 'check_violation';
  end if;
  svc := case when p_receiver_city = node_city then 'intra_city' else 'inter_city' end;
  -- Walk-in rates, no COD (founder decision, ADR 0012).
  q := private.quote(walk.country_code, svc, node_city, p_receiver_city, p_weight_g, 0,
                     coalesce(p_declared_minor, 0), null, 'walk_in');
  total := (q ->> 'total_minor')::bigint;
  tax := coalesce((q ->> 'tax_minor')::bigint, 0);
  cur := q ->> 'currency';

  new_awb := private.next_awb(walk.country_code);
  insert into public.parcels (
    awb, country_code, seller_id, booked_via, service, origin_node_id, current_node_id,
    receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
    weight_grams, currency, declared_value_minor, cod_amount_minor, delivery_fee_minor,
    created_by, booking_key, price_quote, sender_name, sender_phone, prepaid_at_counter)
  values (
    new_awb, walk.country_code, walk.id, 'counter', svc, p_node, p_node,
    btrim(p_receiver_name), p_receiver_phone, nullif(lower(btrim(coalesce(p_receiver_email, ''))), ''),
    btrim(p_receiver_address), p_receiver_city,
    p_weight_g, cur, coalesce(p_declared_minor, 0), 0, (q ->> 'delivery_fee_minor')::bigint,
    me, p_booking_key, q, btrim(p_sender_name), p_sender_phone, true)
  returning id into pid;

  -- The parcel is in the counter's hands: BOOKED -> CONFIRMED -> PICKED (existing edges).
  update public.parcels set state = 'CONFIRMED' where id = pid;
  update public.parcels set state = 'PICKED' where id = pid;
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
  values (pid, 'counter_booked', 'BOOKED', 'PICKED', p_node, me, now());

  dr := case when p_method = 'cash' then private.ledger_account('NODE_CASH', cur, p_node => p_node)
             else private.ledger_account('COMPANY_BANK', cur) end;
  jid := private.post_journal('counter_payment', cur, jsonb_build_array(
      jsonb_build_object('account', dr, 'amount', total),
      jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -(total - tax)))
    || case when tax > 0 then jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('TAX_PAYABLE', cur), 'amount', -tax)) else '[]'::jsonb end,
    pid, new_awb, null, 'counter:' || pid::text);
  insert into public.counter_transactions (node_id, parcel_id, amount_minor, currency, method, taken_by, journal_id,
    wallet_provider, wallet_ref)
  values (p_node, pid, total, cur, p_method, me, jid,
    case when p_method = 'wallet' then p_wallet_provider end, case when p_method = 'wallet' then ref end)
  returning * into tx;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'counter_booked', 'parcel', pid::text,
    jsonb_build_object('awb', new_awb, 'node', p_node, 'total_minor', total, 'method', p_method, 'receipt_no', tx.receipt_no));
  return jsonb_build_object('awb', new_awb, 'repeat', false, 'receipt_no', tx.receipt_no, 'total_minor', total,
    'quote', q, 'method', p_method);
end $$;

-- Receipt for printing / reprinting at the same node.
create function public.counter_receipt(p_awb text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.parcels;
  tx public.counter_transactions;
begin
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, ''))) and prepaid_at_counter;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'check_violation';
  end if;
  select * into tx from public.counter_transactions where parcel_id = p.id;
  if not private.can_work_node(tx.node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'receipt_no', tx.receipt_no, 'paid_at', tx.created_at, 'method', tx.method,
    'wallet_provider', tx.wallet_provider, 'wallet_ref', tx.wallet_ref,
    'node', (select code from public.nodes where id = tx.node_id),
    'origin_city', (select c.name from public.nodes n join public.cities c on c.id = n.city_id where n.id = tx.node_id),
    'awb', p.awb, 'service', p.service, 'weight_g', p.weight_grams,
    'sender_name', p.sender_name, 'sender_phone', p.sender_phone,
    'receiver_name', p.receiver_name, 'receiver_phone', p.receiver_phone, 'receiver_address', p.receiver_address,
    'destination_city', (select name from public.cities where id = p.receiver_city_id),
    'quote', p.price_quote, 'total_minor', tx.amount_minor,
    'taken_by', (select full_name from public.profiles where id = tx.taken_by));
end $$;

revoke all on function public.counter_book(uuid, text, text, text, text, text, uuid, int, bigint, text, text, text, text, text) from public, anon;
revoke all on function public.counter_receipt(text) from public, anon;
grant execute on function public.counter_book(uuid, text, text, text, text, text, uuid, int, bigint, text, text, text, text, text) to authenticated;
grant execute on function public.counter_receipt(text) to authenticated;
