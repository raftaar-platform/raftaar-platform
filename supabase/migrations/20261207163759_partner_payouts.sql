-- T-143 step 3 (ADR 0016): monthly partner statement, maker-checker payout, shortage recovery.
--   Shortage recovered:  Dr PARTNER_PAYABLE (node)  Cr SUSPENSE   (close SHORT_PENDING -> SHORT_RECOVERED)
--   Payout paid:         Dr PARTNER_PAYABLE (node)  Cr COMPANY_BANK
-- Three different finance people: the one who creates the statement cannot approve it, and the
-- approver cannot mark it paid (same rule as seller payouts).

create table public.partner_payouts (
  id                   uuid primary key default gen_random_uuid(),
  node_id              uuid not null references public.nodes (id),
  period_month         date not null check (extract(day from period_month) = 1),
  currency             char(3) not null,
  amount_minor         bigint not null check (amount_minor > 0),
  statement            jsonb not null,
  status               text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED')),
  created_by           uuid not null references public.profiles (id),
  approved_by          uuid references public.profiles (id),
  approved_at          timestamptz,
  paid_by              uuid references public.profiles (id),
  paid_at              timestamptz,
  bank_transaction_id  text,
  payee_account_last4  text check (payee_account_last4 is null or payee_account_last4 ~ '^[0-9A-Z]{4}$'),
  journal_id           bigint references public.journals (id),
  created_at           timestamptz not null default now(),
  unique (node_id, period_month),
  constraint paid_has_proof check (status <> 'PAID' or (paid_at is not null and bank_transaction_id is not null
    and payee_account_last4 is not null and journal_id is not null))
);
alter table public.partner_payouts enable row level security;
create policy partner_payouts_read on public.partner_payouts for select to authenticated using (
  (select private.can_work_node(node_id)) or (select private.has_any_role(array['finance']::public.app_role[])));

create function private.partner_payable_minor(p_node uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select -coalesce(sum(e.amount_minor), 0) from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'PARTNER_PAYABLE' and a.node_id = p_node;
$$;

create function private.require_finance() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end $$;

-- Finance: recover a day-close shortage from the partner's commission.
create function public.recover_cash_short(p_close uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  c public.cash_closes;
  jid bigint;
begin
  select * into c from public.cash_closes where id = p_close for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if c.status = 'SHORT_RECOVERED' then
    return jsonb_build_object('status', c.status, 'repeat', true);
  end if;
  if c.status <> 'SHORT_PENDING' then
    raise exception 'NOT_A_PENDING_SHORTAGE' using errcode = 'check_violation';
  end if;
  if not private.is_partner_node(c.node_id) then
    raise exception 'NOT_A_PARTNER_NODE' using errcode = 'check_violation';
  end if;
  jid := private.post_journal('cash_short_recovered', c.currency, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('PARTNER_PAYABLE', c.currency, p_node => c.node_id), 'amount', -c.difference_minor),
    jsonb_build_object('account', private.ledger_account('SUSPENSE', c.currency), 'amount', c.difference_minor)),
    null, c.id::text, nullif(btrim(coalesce(p_note, '')), ''), 'cash_short_recovered:' || c.id::text);
  update public.cash_closes set status = 'SHORT_RECOVERED' where id = c.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'cash_short_recovered', 'cash_close', c.id::text,
    jsonb_build_object('node', c.node_id, 'amount', -c.difference_minor, 'journal', jid));
  return jsonb_build_object('status', 'SHORT_RECOVERED', 'repeat', false, 'amount_minor', -c.difference_minor);
end $$;

-- Finance (maker): the month's statement for one partner node. One statement per node per month.
create function public.create_partner_statement(p_node uuid, p_month date) returns jsonb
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

-- Finance (checker): approve. Not the person who created the statement.
create function public.approve_partner_payout(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  p public.partner_payouts;
begin
  select * into p from public.partner_payouts where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if p.status = 'APPROVED' then
    return to_jsonb(p) || jsonb_build_object('repeat', true);
  end if;
  if p.status <> 'DRAFT' then
    raise exception 'NOT_DRAFT' using errcode = 'check_violation';
  end if;
  if p.created_by = me then
    raise exception 'MAKER_CHECKER' using errcode = 'insufficient_privilege';
  end if;
  update public.partner_payouts set status = 'APPROVED', approved_by = me, approved_at = now() where id = p.id returning * into p;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'partner_payout_approved', 'partner_payout', p.id::text, jsonb_build_object('amount', p.amount_minor));
  return to_jsonb(p) || jsonb_build_object('repeat', false);
end $$;

-- Finance (payer): record the bank transfer. Not the approver. Amount cannot exceed what is owed now.
create function public.mark_partner_payout_paid(p_id uuid, p_bank_txn text, p_payee_last4 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  p public.partner_payouts;
  txn text := upper(btrim(coalesce(p_bank_txn, '')));
  last4 text := upper(btrim(coalesce(p_payee_last4, '')));
  jid bigint;
begin
  select * into p from public.partner_payouts where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if p.status = 'PAID' then
    return to_jsonb(p) || jsonb_build_object('repeat', true);
  end if;
  if p.status <> 'APPROVED' then
    raise exception 'NOT_APPROVED' using errcode = 'check_violation';
  end if;
  if p.approved_by = me then
    raise exception 'MAKER_CHECKER' using errcode = 'insufficient_privilege';
  end if;
  if txn !~ '^[A-Z0-9-]{4,60}$' or last4 !~ '^[0-9A-Z]{4}$' then
    raise exception 'PROOF_REQUIRED' using errcode = 'check_violation';
  end if;
  if p.amount_minor > private.partner_payable_minor(p.node_id) then
    raise exception 'MORE_THAN_OWED' using errcode = 'check_violation';
  end if;
  jid := private.post_journal('partner_payout', p.currency, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('PARTNER_PAYABLE', p.currency, p_node => p.node_id), 'amount', p.amount_minor),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', p.currency), 'amount', -p.amount_minor)),
    null, txn, null, 'partner_payout:' || p.id::text);
  update public.partner_payouts set status = 'PAID', paid_by = me, paid_at = now(), bank_transaction_id = txn,
    payee_account_last4 = last4, journal_id = jid where id = p.id returning * into p;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'partner_payout_paid', 'partner_payout', p.id::text, jsonb_build_object('amount', p.amount_minor, 'txn', txn));
  return to_jsonb(p) || jsonb_build_object('repeat', false);
end $$;

-- Finance overview: every partner node with what is owed, pending shortages and payouts.
create function public.partner_settlement_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_finance();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'node_id', n.id, 'code', n.code, 'name', n.name, 'type', n.type, 'city', c.name,
      'owed_minor', private.partner_payable_minor(n.id),
      'cash_held_minor', private.node_cash_minor(n.id),
      'last_close', (select max(business_date) from public.cash_closes x where x.node_id = n.id),
      'last_deposit', (select max(deposited_on) from public.bank_deposits x where x.node_id = n.id),
      'shortages_pending', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'date', x.business_date,
          'amount_minor', -x.difference_minor, 'reason', x.reason) order by x.business_date), '[]'::jsonb)
        from public.cash_closes x where x.node_id = n.id and x.status = 'SHORT_PENDING'),
      'payouts', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'month', x.period_month, 'amount_minor', x.amount_minor,
          'status', x.status) order by x.period_month desc), '[]'::jsonb)
        from public.partner_payouts x where x.node_id = n.id)) order by n.code), '[]'::jsonb)
    from public.nodes n join public.cities c on c.id = n.city_id
    where private.is_partner_node(n.id));
end $$;

revoke all on function private.partner_payable_minor(uuid), private.require_finance() from public, anon, authenticated;
revoke all on function public.recover_cash_short(uuid, text), public.create_partner_statement(uuid, date),
  public.approve_partner_payout(uuid), public.mark_partner_payout_paid(uuid, text, text),
  public.partner_settlement_overview() from public, anon;
grant execute on function public.recover_cash_short(uuid, text), public.create_partner_statement(uuid, date),
  public.approve_partner_payout(uuid), public.mark_partner_payout_paid(uuid, text, text),
  public.partner_settlement_overview() to authenticated;
