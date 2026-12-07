-- ADR 0018 (founder decision, 7 Dec 2026): follow the cash discipline of TCS, Leopards, DHL and
-- standard courier practice everywhere.
-- 1. No outlet or hub (company-run or partner) closes a day short: all cash is submitted the same day.
-- 2. A rider still holding COD from an earlier business day, or over the cash limit (BR-02), gets no
--    new delivery run until it is handed in.
-- 3. A partner's monthly statement is held while any of its cash days is unsettled (cash moved on a
--    past day and no close on or after that day).

-- Cash a rider has held since before today (Karachi) that has not been handed in today.
create function private.rider_old_cash_minor(p_rider uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce(sum(e.amount_minor) filter (where e.created_at < start_ts), 0)
    + coalesce(sum(e.amount_minor) filter (where e.created_at >= start_ts and e.amount_minor < 0), 0))
  from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  cross join (select (private.pk_now()::date)::timestamp at time zone 'Asia/Karachi' as start_ts) t
  where a.type = 'RIDER_CASH' and a.rider_id = p_rider;
$$;

-- True when the node moved cash on a past business day and has no close on or after that day.
create function private.node_has_unsettled_cash_day(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ledger_entries e
    join public.ledger_accounts a on a.id = e.account_id
    where a.type = 'NODE_CASH' and a.node_id = p_node
      and (e.created_at at time zone 'Asia/Karachi')::date < private.pk_now()::date
      and not exists (select 1 from public.cash_closes c where c.node_id = p_node
                      and c.business_date >= (e.created_at at time zone 'Asia/Karachi')::date));
$$;

revoke all on function private.rider_old_cash_minor(uuid), private.node_has_unsettled_cash_day(uuid)
  from public, anon, authenticated;

create or replace function public.close_cash_day(p_node uuid, p_counted_minor bigint, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  today date := private.pk_now()::date;
  cur char(3);
  expected bigint;
  diff bigint;
  jid bigint;
  st text;
  c public.cash_closes;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.cash_closes where node_id = p_node and business_date = today;
  if found then
    return to_jsonb(c) || jsonb_build_object('repeat', true);
  end if;
  if p_counted_minor is null or p_counted_minor < 0 then
    raise exception 'COUNT_REQUIRED' using errcode = 'check_violation';
  end if;
  cur := private.node_currency(p_node);
  expected := private.node_cash_minor(p_node);
  diff := p_counted_minor - expected;
  if diff < 0 then
    -- Every node (ADR 0018): nothing is written; the day stays open until the full amount is in.
    raise exception 'CASH_SHORT_DAY_STAYS_OPEN' using errcode = 'check_violation',
      hint = 'short_minor=' || (-diff)::text;
  end if;
  if diff > 0 then
    st := 'OVER';
    jid := private.post_journal('cash_close_over', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => p_node), 'amount', diff),
      jsonb_build_object('account', private.ledger_account('SUSPENSE', cur), 'amount', -diff)),
      null, null, nullif(btrim(coalesce(p_reason, '')), ''), 'cash_close:' || p_node::text || ':' || today::text);
  else
    st := 'BALANCED';
  end if;
  insert into public.cash_closes (node_id, business_date, expected_minor, counted_minor, currency, reason, status, journal_id, closed_by)
  values (p_node, today, expected, p_counted_minor, cur, nullif(btrim(coalesce(p_reason, '')), ''), st, jid, me)
  returning * into c;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'cash_day_closed', 'node', p_node::text,
    jsonb_build_object('date', today, 'expected', expected, 'counted', p_counted_minor, 'status', st));
  return to_jsonb(c) || jsonb_build_object('repeat', false);
end $$;

create or replace function public.dispatch_for_delivery(p_node uuid, p_rider uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.riders where profile_id = p_rider and active and home_node_id = p_node) then
    raise exception 'RIDER_NOT_ACTIVE_HERE' using errcode = 'check_violation';
  end if;
  -- ADR 0018: no new run while the rider still holds COD from an earlier day or is over the cash limit.
  if private.rider_old_cash_minor(p_rider) > 0 then
    raise exception 'RIDER_COD_NOT_SETTLED' using errcode = 'check_violation',
      hint = 'old_cash_minor=' || private.rider_old_cash_minor(p_rider)::text;
  end if;
  if coalesce(private.rider_cash_status(p_rider), 'OK') = 'LOCKED' then
    raise exception 'RIDER_CASH_LIMIT' using errcode = 'check_violation';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 100 then
    raise exception 'ONE_TO_100_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if p.current_node_id is distinct from p_node or p.destination_node_id is distinct from p_node then
        raise exception 'NOT_AT_THIS_HUB';
      end if;
      if p.state not in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED') then
        raise exception 'NOT_READY:%', p.state;
      end if;
      update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = p_rider where id = p.id;
      insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
      values (p.id, 'dispatched', p_node, (select auth.uid()), now(), jsonb_build_object('rider', p_rider));
      out := out || jsonb_build_object('awb', a, 'ok', true, 'attempt', p.attempts + 1);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false,
        'error', case when sqlerrm like 'Maximum 3 delivery attempts%' then 'MAX_ATTEMPTS' else split_part(sqlerrm, ':', 1) end);
    end;
  end loop;
  return out;
end $$;

create or replace function public.create_partner_statement(p_node uuid, p_month date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  m date := date_trunc('month', p_month)::date;
  owed bigint;
  cur char(3);
  st jsonb;
  p public.partner_payouts;
begin
  if not private.is_partner_node(p_node) then
    raise exception 'NOT_A_PARTNER_NODE' using errcode = 'check_violation';
  end if;
  if m >= date_trunc('month', private.pk_now())::date then
    raise exception 'MONTH_NOT_OVER' using errcode = 'check_violation';
  end if;
  select * into p from public.partner_payouts where node_id = p_node and period_month = m;
  if found then
    return to_jsonb(p) || jsonb_build_object('repeat', true);
  end if;
  -- ADR 0018: payment is held while the partner has cash not yet accounted for by a day close.
  if private.node_has_unsettled_cash_day(p_node) then
    raise exception 'OPEN_CASH_DAYS' using errcode = 'check_violation';
  end if;
  -- Earned up to the end of that month (commission minus recovered shortages, payouts excluded),
  -- minus every earlier statement, so later months are never paid twice.
  owed := (select -coalesce(sum(e.amount_minor), 0) from public.ledger_entries e
           join public.ledger_accounts a on a.id = e.account_id
           join public.journals j on j.id = e.journal_id
           where a.type = 'PARTNER_PAYABLE' and a.node_id = p_node and j.kind <> 'partner_payout'
             and (e.created_at at time zone 'Asia/Karachi') < (m + interval '1 month'))
        - (select coalesce(sum(amount_minor), 0) from public.partner_payouts
           where node_id = p_node and status <> 'CANCELLED');
  if owed <= 0 then
    raise exception 'NOTHING_OWED' using errcode = 'check_violation';
  end if;
  cur := private.node_currency(p_node);
  st := jsonb_build_object(
    'month', m,
    'commission', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('parcels', n, 'amount_minor', amt)), '{}'::jsonb)
      from (select kind, count(*) n, sum(amount_minor) amt from public.partner_commissions
            where node_id = p_node and (created_at at time zone 'Asia/Karachi')::date >= m
              and (created_at at time zone 'Asia/Karachi')::date < (m + interval '1 month')::date
            group by kind) s),
    'shortages_recovered_minor', (select coalesce(sum(-difference_minor), 0) from public.cash_closes
      where node_id = p_node and status = 'SHORT_RECOVERED' and business_date >= m and business_date < (m + interval '1 month')::date),
    'shortages_pending', (select count(*) from public.cash_closes where node_id = p_node and status = 'SHORT_PENDING'),
    'owed_minor', owed);
  insert into public.partner_payouts (node_id, period_month, currency, amount_minor, statement, created_by)
  values (p_node, m, cur, owed, st, me) returning * into p;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'partner_statement_created', 'partner_payout', p.id::text, jsonb_build_object('node', p_node, 'month', m, 'amount', owed));
  return to_jsonb(p) || jsonb_build_object('repeat', false);
end $$;
