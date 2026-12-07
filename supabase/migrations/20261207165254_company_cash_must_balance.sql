-- ADR 0017 (founder decision, 7 Dec 2026): at a company-run outlet or hub, all cash taken that day
-- (counter fees and COD handed in by riders) must be submitted in full. The day cannot be closed
-- while the count is short; the responsible staff make up the difference first. Partner nodes keep
-- ADR 0016 (shortage recovered from the partner's commission). Finance sees every day left open.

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
  if diff < 0 and not private.is_partner_node(p_node) then
    -- Nothing is written: the day stays open until the full amount is in the drawer.
    raise exception 'CASH_SHORT_DAY_STAYS_OPEN' using errcode = 'check_violation',
      hint = 'short_minor=' || (-diff)::text;
  end if;
  if diff < 0 and char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  if diff < 0 then
    st := 'SHORT_PENDING';
    jid := private.post_journal('cash_close_short', cur, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('SUSPENSE', cur), 'amount', -diff),
      jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => p_node), 'amount', diff)),
      null, null, btrim(p_reason), 'cash_close:' || p_node::text || ':' || today::text);
  elsif diff > 0 then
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

-- Finance / ops: past business days (last p_days, not today) on which a node moved cash but never
-- closed. Company-run and partner nodes both appear; company nodes are the ones the rule blocks.
create function public.unclosed_cash_days(p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.pk_now()::date;
begin
  if not private.has_any_role(array['finance', 'admin', 'super_admin']::public.app_role[]) then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'node_id', d.node_id, 'code', n.code, 'name', n.name, 'type', n.type,
      'partner', private.is_partner_node(d.node_id), 'date', d.day,
      'cash_held_minor', private.node_cash_minor(d.node_id)) order by d.day, n.code), '[]'::jsonb)
    from (select distinct a.node_id, (e.created_at at time zone 'Asia/Karachi')::date as day
          from public.ledger_entries e join public.ledger_accounts a on a.id = e.account_id
          where a.type = 'NODE_CASH' and a.node_id is not null
            and (e.created_at at time zone 'Asia/Karachi')::date >= today - greatest(1, least(coalesce(p_days, 14), 90))
            and (e.created_at at time zone 'Asia/Karachi')::date < today) d
    join public.nodes n on n.id = d.node_id
    where not exists (select 1 from public.cash_closes c where c.node_id = d.node_id and c.business_date = d.day));
end $$;

revoke all on function public.unclosed_cash_days(int) from public, anon;
grant execute on function public.unclosed_cash_days(int) to authenticated;
