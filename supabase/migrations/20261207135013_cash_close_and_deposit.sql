-- T-143 step 1 (ADR 0016): daily cash close and daily bank deposit at outlets and hubs.
--   Close, cash short:  Dr SUSPENSE   Cr NODE_CASH   (finance later recovers it from the partner)
--   Close, cash over:   Dr NODE_CASH  Cr SUSPENSE
--   Bank deposit:       Dr COMPANY_BANK  Cr NODE_CASH   (slip number unique)

-- PARTNER_PAYABLE belongs to a partner node, like NODE_CASH.
alter table public.ledger_accounts drop constraint owner_matches_type;
alter table public.ledger_accounts add constraint owner_matches_type check (
  case type
    when 'RIDER_CASH'      then rider_id is not null and node_id is null and seller_id is null
    when 'RIDER_EARNINGS'  then rider_id is not null and node_id is null and seller_id is null
    when 'NODE_CASH'       then node_id is not null and rider_id is null and seller_id is null
    when 'PARTNER_PAYABLE' then node_id is not null and rider_id is null and seller_id is null
    when 'SELLER_PAYABLE'  then seller_id is not null and rider_id is null and node_id is null
    else rider_id is null and node_id is null and seller_id is null
  end
);

create function private.node_cash_minor(p_node uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.amount_minor), 0)
  from public.ledger_entries e join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'NODE_CASH' and a.node_id = p_node;
$$;

create function private.node_currency(p_node uuid) returns char(3)
language sql stable security definer set search_path = '' as $$
  select c.currency from public.nodes n join public.cities ci on ci.id = n.city_id
  join public.countries c on c.code = ci.country_code where n.id = p_node;
$$;

create table public.cash_closes (
  id              uuid primary key default gen_random_uuid(),
  node_id         uuid not null references public.nodes (id),
  business_date   date not null,
  expected_minor  bigint not null,
  counted_minor   bigint not null check (counted_minor >= 0),
  difference_minor bigint generated always as (counted_minor - expected_minor) stored,
  currency        char(3) not null,
  reason          text check (reason is null or char_length(reason) <= 300),
  status          text not null check (status in ('BALANCED', 'SHORT_PENDING', 'SHORT_RECOVERED', 'SHORT_WRITTEN_OFF', 'OVER')),
  journal_id      bigint references public.journals (id),
  closed_by       uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  unique (node_id, business_date),
  constraint short_has_reason check (counted_minor >= expected_minor or char_length(btrim(coalesce(reason, ''))) >= 5)
);

create table public.bank_deposits (
  id            uuid primary key default gen_random_uuid(),
  node_id       uuid not null references public.nodes (id),
  amount_minor  bigint not null check (amount_minor > 0),
  currency      char(3) not null,
  slip_no       text not null unique check (slip_no ~ '^[A-Z0-9-]{4,40}$'),
  slip_path     text,
  deposited_on  date not null,
  recorded_by   uuid not null references public.profiles (id),
  journal_id    bigint not null references public.journals (id),
  created_at    timestamptz not null default now()
);
create index bank_deposits_node_idx on public.bank_deposits (node_id, deposited_on desc);
create trigger bank_deposits_append_only before update or delete on public.bank_deposits
  for each row execute function private.forbid_update_delete();

alter table public.cash_closes enable row level security;
alter table public.bank_deposits enable row level security;
create policy cash_closes_read on public.cash_closes for select to authenticated using (
  (select private.can_work_node(node_id)) or (select private.has_any_role(array['finance']::public.app_role[])));
create policy bank_deposits_read on public.bank_deposits for select to authenticated using (
  (select private.can_work_node(node_id)) or (select private.has_any_role(array['finance']::public.app_role[])));

-- What the screen shows before closing: cash the system expects, today's close and deposits.
create function public.node_cash_position(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.pk_now()::date;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'expected_minor', private.node_cash_minor(p_node),
    'currency', private.node_currency(p_node),
    'business_date', today,
    'closed_today', (select to_jsonb(c) from public.cash_closes c where c.node_id = p_node and c.business_date = today),
    'deposits_today', (select coalesce(sum(amount_minor), 0) from public.bank_deposits d
                       where d.node_id = p_node and d.deposited_on = today),
    'last_deposit_on', (select max(deposited_on) from public.bank_deposits d where d.node_id = p_node));
end $$;

-- Close the day once per node per day. A second press returns the same close.
create function public.close_cash_day(p_node uuid, p_counted_minor bigint, p_reason text default null)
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

-- Daily bank deposit of the node's cash, with the bank slip number (and photo path when uploaded).
create function public.record_bank_deposit(
  p_node uuid, p_amount_minor bigint, p_slip_no text, p_deposited_on date default null, p_slip_path text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  slip text := upper(btrim(coalesce(p_slip_no, '')));
  on_date date := coalesce(p_deposited_on, private.pk_now()::date);
  cur char(3);
  held bigint;
  jid bigint;
  d public.bank_deposits;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if slip !~ '^[A-Z0-9-]{4,40}$' then
    raise exception 'SLIP_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into d from public.bank_deposits where slip_no = slip;
  if found then
    if d.node_id = p_node and d.amount_minor = p_amount_minor then
      return to_jsonb(d) || jsonb_build_object('repeat', true);
    end if;
    raise exception 'SLIP_ALREADY_USED' using errcode = 'check_violation';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_REQUIRED' using errcode = 'check_violation';
  end if;
  if on_date > private.pk_now()::date or on_date < private.pk_now()::date - 7 then
    raise exception 'BAD_DATE' using errcode = 'check_violation';
  end if;
  held := private.node_cash_minor(p_node);
  if p_amount_minor > held then
    raise exception 'MORE_THAN_CASH_HELD' using errcode = 'check_violation';
  end if;
  cur := private.node_currency(p_node);
  jid := private.post_journal('bank_deposit', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', cur), 'amount', p_amount_minor),
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => p_node), 'amount', -p_amount_minor)),
    null, slip, null, 'bank_deposit:' || slip);
  insert into public.bank_deposits (node_id, amount_minor, currency, slip_no, slip_path, deposited_on, recorded_by, journal_id)
  values (p_node, p_amount_minor, cur, slip, p_slip_path, on_date, me, jid)
  returning * into d;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'bank_deposit_recorded', 'node', p_node::text,
    jsonb_build_object('amount', p_amount_minor, 'slip', slip, 'on', on_date));
  return to_jsonb(d) || jsonb_build_object('repeat', false);
end $$;

revoke all on function private.node_cash_minor(uuid), private.node_currency(uuid) from public, anon, authenticated;
revoke all on function public.node_cash_position(uuid), public.close_cash_day(uuid, bigint, text),
  public.record_bank_deposit(uuid, bigint, text, date, text) from public, anon;
grant execute on function public.node_cash_position(uuid), public.close_cash_day(uuid, bigint, text),
  public.record_bank_deposit(uuid, bigint, text, date, text) to authenticated;
