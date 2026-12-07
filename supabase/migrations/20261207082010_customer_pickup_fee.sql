-- T-122 slice 2 (ADR 0014): the home-pickup fee is recorded when the rider hands the cash (or the
-- customer's JazzCash/Easypaisa transaction ID) in at the hub or counter. Posted exactly like a
-- counter payment (ADR 0012). A home-pickup parcel cannot be scanned into a hub until it is paid.

create function public.collect_customer_fee(
  p_node uuid, p_awb text, p_method text, p_wallet_provider text default null, p_wallet_ref text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  p public.parcels;
  tx public.counter_transactions;
  total bigint;
  tax bigint;
  cur char(3);
  dr uuid;
  jid bigint;
  ref text := nullif(upper(btrim(coalesce(p_wallet_ref, ''))), '');
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, ''))) and booked_via = 'customer_web' for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  -- Second press or a retry after a lost answer: give the receipt back, take nothing twice.
  if p.prepaid_at_counter then
    select * into tx from public.counter_transactions where parcel_id = p.id;
    if tx.node_id = p_node then
      return jsonb_build_object('awb', p.awb, 'repeat', true, 'receipt_no', tx.receipt_no, 'total_minor', tx.amount_minor);
    end if;
    raise exception 'ALREADY_PAID' using errcode = 'check_violation';
  end if;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKED') then
    raise exception 'NOT_COLLECTABLE' using errcode = 'check_violation';
  end if;
  if p_method not in ('cash', 'wallet') then
    raise exception 'BAD_METHOD' using errcode = 'check_violation';
  end if;
  if p_method = 'wallet' and (p_wallet_provider not in ('jazzcash', 'easypaisa') or ref is null or ref !~ '^[A-Z0-9-]{6,40}$') then
    raise exception 'WALLET_DETAILS_REQUIRED' using errcode = 'check_violation';
  end if;
  total := (p.price_quote ->> 'total_minor')::bigint;
  tax := coalesce((p.price_quote ->> 'tax_minor')::bigint, 0);
  cur := p.currency;

  dr := case when p_method = 'cash' then private.ledger_account('NODE_CASH', cur, p_node => p_node)
             else private.ledger_account('COMPANY_BANK', cur) end;
  jid := private.post_journal('counter_payment', cur, jsonb_build_array(
      jsonb_build_object('account', dr, 'amount', total),
      jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -(total - tax)))
    || case when tax > 0 then jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('TAX_PAYABLE', cur), 'amount', -tax)) else '[]'::jsonb end,
    p.id, p.awb, null, 'counter:' || p.id::text);
  insert into public.counter_transactions (node_id, parcel_id, amount_minor, currency, method, taken_by, journal_id,
    wallet_provider, wallet_ref)
  values (p_node, p.id, total, cur, p_method, me, jid,
    case when p_method = 'wallet' then p_wallet_provider end, case when p_method = 'wallet' then ref end)
  returning * into tx;
  update public.parcels set prepaid_at_counter = true where id = p.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'customer_fee_collected', 'parcel', p.id::text,
    jsonb_build_object('awb', p.awb, 'node', p_node, 'total_minor', total, 'method', p_method, 'receipt_no', tx.receipt_no));
  return jsonb_build_object('awb', p.awb, 'repeat', false, 'receipt_no', tx.receipt_no, 'total_minor', total, 'method', p_method);
end $$;
revoke all on function public.collect_customer_fee(uuid, text, text, text, text) from public, anon;
grant execute on function public.collect_customer_fee(uuid, text, text, text, text) to authenticated;

-- Home-pickup parcels must be paid before they enter the network (same body, one new check).
create or replace function public.hub_receive(p_node uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
  steps public.parcel_state[];
  s public.parcel_state;
  dest uuid;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 200 then
    raise exception 'ONE_TO_200_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if p.booked_via = 'customer_web' and not p.prepaid_at_counter then
        raise exception 'FEE_NOT_PAID';
      end if;
      steps := case p.state
        when 'BOOKED' then array['CONFIRMED', 'PICKED', 'IN_HUB']::public.parcel_state[]
        when 'CONFIRMED' then array['PICKED', 'IN_HUB']::public.parcel_state[]
        when 'PICKED' then array['IN_HUB']::public.parcel_state[]
        when 'ON_HOLD' then array['IN_HUB']::public.parcel_state[]
        when 'IN_TRANSIT' then array['DEST_HUB']::public.parcel_state[]
        else null end;
      if steps is null then
        raise exception 'NOT_RECEIVABLE:%', p.state;
      end if;
      if p.state = 'IN_TRANSIT' and p.destination_node_id is distinct from p_node then
        raise exception 'WRONG_HUB';
      end if;
      dest := coalesce(p.destination_node_id, private.delivery_node_for_city(p.receiver_city_id));
      update public.parcels
      set origin_node_id = coalesce(origin_node_id, p_node), destination_node_id = dest,
          current_node_id = p_node
      where id = p.id;
      foreach s in array steps loop
        update public.parcels set state = s where id = p.id;
      end loop;
      insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
      values (p.id, 'hub_scan_in', p.state, steps[cardinality(steps)], p_node, (select auth.uid()), now());
      out := out || jsonb_build_object('awb', a, 'ok', true, 'from', p.state, 'to', steps[cardinality(steps)],
        'local', dest = p_node);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false, 'error', split_part(sqlerrm, ':', 1),
        'state', p.state);
    end;
  end loop;
  return out;
end $$;

