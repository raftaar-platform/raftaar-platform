-- T-143 step 6 (FL-27, FL-32, ADR 0016): last pieces of counter cash and franchise settlement.
--  1. Outlet COD handover commission (Rs 20, partner_rates 'outlet_cod_handover'), defined in step 2
--     but waiting for counter hand-over, which T-138 built (COUNTER_OTP at the outlet).
--     Posting unchanged: Dr COMMISSION_EXPENSE / Cr PARTNER_PAYABLE (that node).
--  2. node_day_report: one day's cash at a node, receipt by receipt against the ledger, so an
--     outlet's cash reconciles to its receipts.

create function private.commission_on_counter_handover() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ntype public.node_type;
  amt bigint;
begin
  if new.state <> 'DELIVERED' or old.state = 'DELIVERED' or new.pod_method is distinct from 'COUNTER_OTP'
     or new.current_node_id is null then
    return new;
  end if;
  select type into ntype from public.nodes where id = new.current_node_id;
  if ntype <> 'franchise_outlet' or not private.is_partner_node(new.current_node_id) then
    return new;
  end if;
  select value into amt from public.partner_rates where country_code = new.country_code and kind = 'outlet_cod_handover';
  if coalesce(amt, 0) <= 0 then return new; end if;
  perform private.accrue_partner_commission(new.current_node_id, new.id, 'outlet_cod_handover', null, amt,
    (select c.currency from public.countries c where c.code = new.country_code));
  return new;
end $$;
create trigger parcels_partner_handover_commission after update of state on public.parcels
  for each row execute function private.commission_on_counter_handover();
revoke all on function private.commission_on_counter_handover() from public, anon, authenticated;

-- One day (Pakistan time) of cash at a node: what came in and went out of NODE_CASH by kind,
-- counter receipts against their ledger lines, counter COD hand-overs, rider deposits, the close
-- and bank deposits. Node staff of that node or finance.
create function public.node_day_report(p_node uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 timestamptz := (p_day::timestamp) at time zone 'Asia/Karachi';
  d1 timestamptz := ((p_day + 1)::timestamp) at time zone 'Asia/Karachi';
  receipts_cash bigint;
  receipts_ledger bigint;
  cash_acc uuid[];
begin
  if not (private.can_work_node(p_node) or private.has_any_role(array['finance', 'super_admin']::public.app_role[])) then
    raise exception 'NOT_YOUR_NODE' using errcode = 'insufficient_privilege';
  end if;
  select array_agg(id) into cash_acc from public.ledger_accounts where type = 'NODE_CASH' and node_id = p_node;
  select coalesce(sum(amount_minor), 0) into receipts_cash from public.counter_transactions
  where node_id = p_node and method = 'cash' and created_at >= d0 and created_at < d1;
  select coalesce(sum(e.amount_minor), 0) into receipts_ledger
  from public.ledger_entries e join public.counter_transactions t on t.journal_id = e.journal_id
  where t.node_id = p_node and t.method = 'cash' and t.created_at >= d0 and t.created_at < d1
    and e.account_id = any (coalesce(cash_acc, '{}'));
  return jsonb_build_object(
    'day', p_day,
    'node', (select jsonb_build_object('code', n.code, 'name', n.name, 'type', n.type,
               'partner', private.is_partner_node(n.id)) from public.nodes n where n.id = p_node),
    'cash_by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', k, 'in_minor', i, 'out_minor', o) order by k)
      from (select j.kind k, sum(greatest(e.amount_minor, 0)) i, -sum(least(e.amount_minor, 0)) o
            from public.ledger_entries e join public.journals j on j.id = e.journal_id
            where e.account_id = any (coalesce(cash_acc, '{}')) and e.created_at >= d0 and e.created_at < d1
            group by j.kind) s), '[]'::jsonb),
    'receipts', jsonb_build_object(
      'count', (select count(*) from public.counter_transactions where node_id = p_node
                and created_at >= d0 and created_at < d1),
      'cash_minor', receipts_cash,
      'other_minor', (select coalesce(sum(amount_minor), 0) from public.counter_transactions where node_id = p_node
                and method <> 'cash' and created_at >= d0 and created_at < d1),
      'ledger_cash_minor', receipts_ledger,
      'match', receipts_cash = receipts_ledger),
    'counter_cod', (select jsonb_build_object('parcels', count(*), 'cod_minor', coalesce(sum(cod_amount_minor), 0))
      from public.parcels where current_node_id = p_node and pod_method = 'COUNTER_OTP'
        and delivered_at >= d0 and delivered_at < d1),
    'rider_deposits', (select jsonb_build_object('count', count(*), 'amount_minor', coalesce(sum(amount_minor), 0))
      from public.cash_deposits where node_id = p_node and created_at >= d0 and created_at < d1),
    'bank_deposits', (select jsonb_build_object('count', count(*), 'amount_minor', coalesce(sum(amount_minor), 0))
      from public.bank_deposits where node_id = p_node and deposited_on = p_day),
    'close', (select jsonb_build_object('expected_minor', c.expected_minor, 'counted_minor', c.counted_minor,
        'difference_minor', c.difference_minor, 'status', c.status, 'reason', c.reason)
      from public.cash_closes c where c.node_id = p_node and c.business_date = p_day),
    'commission', (select jsonb_build_object('parcels', count(*), 'amount_minor', coalesce(sum(amount_minor), 0))
      from public.partner_commissions where node_id = p_node and created_at >= d0 and created_at < d1),
    'cash_now_minor', private.node_cash_minor(p_node));
end $$;
revoke all on function public.node_day_report(uuid, date) from public, anon;
grant execute on function public.node_day_report(uuid, date) to authenticated;
