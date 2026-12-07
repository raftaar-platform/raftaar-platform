-- T-146 (ADR 0019, founder approved 7 Dec 2026). Same levels as packages/domain/src/freelance-limits.ts.
-- 1. Outlet and hub partners hold a refundable Rs 100,000 security deposit (Leopards standard).
--    No commission statement until it is held in full.
-- 2. Freelance riders (gig, community carrier): COD they may hold (cash in hand + COD on parcels
--    out with them) rises with delivered COD parcels: Rs 3,000 -> 5,000 (50) -> 10,000 (150) ->
--    15,000 (300). A COD shortage in the last 90 days holds them at level 1. Level 1 carries at
--    most 10 parcels. A rider's own deposit (max Rs 50,000) raises the limit to the deposit and
--    lifts the parcel cap.
--    Deposit received:  Dr COMPANY_BANK  Cr SECURITY_DEPOSIT (owner: node or rider)

alter table public.ledger_accounts drop constraint owner_matches_type;
alter table public.ledger_accounts add constraint owner_matches_type check (
  case type
    when 'RIDER_CASH'       then rider_id is not null and node_id is null and seller_id is null
    when 'RIDER_EARNINGS'   then rider_id is not null and node_id is null and seller_id is null
    when 'NODE_CASH'        then node_id is not null and rider_id is null and seller_id is null
    when 'PARTNER_PAYABLE'  then node_id is not null and rider_id is null and seller_id is null
    when 'SECURITY_DEPOSIT' then seller_id is null and ((node_id is not null) <> (rider_id is not null))
    when 'SELLER_PAYABLE'   then seller_id is not null and rider_id is null and node_id is null
    else rider_id is null and node_id is null and seller_id is null
  end
);

alter table public.money_settings
  add column partner_deposit_minor bigint not null default 10000000 check (partner_deposit_minor >= 0),
  add column rider_deposit_max_minor bigint not null default 5000000 check (rider_deposit_max_minor >= 0);

create table public.freelance_levels (
  level               smallint primary key check (level between 1 and 20),
  min_cod_deliveries  int not null unique check (min_cod_deliveries >= 0),
  cash_limit_minor    bigint not null check (cash_limit_minor > 0),
  parcel_cap          int check (parcel_cap is null or parcel_cap > 0)
);
alter table public.freelance_levels enable row level security;
create policy freelance_levels_read on public.freelance_levels for select to authenticated using (true);
-- parity:freelance-levels:start
insert into public.freelance_levels (level, min_cod_deliveries, cash_limit_minor, parcel_cap) values
  (1, 0, 300000, 10),
  (2, 50, 500000, null),
  (3, 150, 1000000, null),
  (4, 300, 1500000, null);
-- parity:freelance-levels:end

create table public.security_deposits (
  id              uuid primary key default gen_random_uuid(),
  node_id         uuid references public.nodes (id),
  rider_id        uuid references public.riders (profile_id),
  amount_minor    bigint not null check (amount_minor > 0),
  currency        char(3) not null,
  bank_reference  text not null unique check (bank_reference ~ '^[A-Z0-9-]{4,60}$'),
  received_by     uuid not null references public.profiles (id),
  journal_id      bigint not null references public.journals (id),
  created_at      timestamptz not null default now(),
  check ((node_id is not null) <> (rider_id is not null))
);
alter table public.security_deposits enable row level security;
create policy security_deposits_read on public.security_deposits for select to authenticated using (
  rider_id = (select auth.uid()) or (node_id is not null and (select private.can_work_node(node_id)))
  or (select private.has_any_role(array['finance', 'admin', 'super_admin']::public.app_role[])));
create trigger security_deposits_append_only before update or delete on public.security_deposits
  for each row execute function private.forbid_update_delete();

create function private.deposit_held_minor(p_node uuid, p_rider uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select -coalesce(sum(e.amount_minor), 0) from public.ledger_entries e
  join public.ledger_accounts a on a.id = e.account_id
  where a.type = 'SECURITY_DEPOSIT'
    and ((p_node is not null and a.node_id = p_node) or (p_rider is not null and a.rider_id = p_rider));
$$;

-- Limits for a freelance rider as jsonb {level, cash_limit_minor, parcel_cap, deposit_minor, cod_deliveries};
-- null for an employee rider (BR-02 cash lock applies to them instead).
create function private.rider_limits(p_rider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k public.rider_kind;
  deliveries int;
  short boolean;
  lv public.freelance_levels;
  dep bigint;
  cap bigint;
begin
  select kind into k from public.riders where profile_id = p_rider;
  if k is null or k = 'employee' then
    return null;
  end if;
  select count(*) into deliveries from public.parcels
  where assigned_rider_id = p_rider and state = 'DELIVERED' and cod_amount_minor > 0;
  short := exists (select 1 from public.incidents where rider_id = p_rider and kind = 'COD_SHORTAGE'
                   and created_at > now() - interval '90 days');
  select * into lv from public.freelance_levels
  where min_cod_deliveries <= case when short then 0 else deliveries end
  order by min_cod_deliveries desc limit 1;
  select s.rider_deposit_max_minor into cap from public.riders r join public.nodes n on n.id = r.home_node_id
  join public.cities c on c.id = n.city_id join public.money_settings s on s.country_code = c.country_code
  where r.profile_id = p_rider;
  dep := least(private.deposit_held_minor(null, p_rider), coalesce(cap, 0));
  return jsonb_build_object('level', lv.level, 'cod_deliveries', deliveries, 'deposit_minor', dep,
    'cash_limit_minor', greatest(lv.cash_limit_minor, dep),
    'parcel_cap', case when dep > 0 then null else lv.parcel_cap end);
end $$;

revoke all on function private.deposit_held_minor(uuid, uuid), private.rider_limits(uuid) from public, anon, authenticated;

-- Finance records a security deposit received in the company bank (bank reference required, repeat safe).
create function public.record_security_deposit(p_node uuid, p_rider uuid, p_amount_minor bigint, p_bank_reference text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_finance();
  ref text := upper(btrim(coalesce(p_bank_reference, '')));
  cur char(3);
  cap bigint;
  jid bigint;
  d public.security_deposits;
begin
  if (p_node is null) = (p_rider is null) then
    raise exception 'NODE_OR_RIDER' using errcode = 'check_violation';
  end if;
  if ref !~ '^[A-Z0-9-]{4,60}$' then
    raise exception 'PROOF_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into d from public.security_deposits where bank_reference = ref;
  if found then
    if d.node_id is not distinct from p_node and d.rider_id is not distinct from p_rider and d.amount_minor = p_amount_minor then
      return to_jsonb(d) || jsonb_build_object('repeat', true);
    end if;
    raise exception 'REFERENCE_ALREADY_USED' using errcode = 'check_violation';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'AMOUNT_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_node is not null then
    if not private.is_partner_node(p_node) then
      raise exception 'NOT_A_PARTNER_NODE' using errcode = 'check_violation';
    end if;
    cur := private.node_currency(p_node);
  else
    if not exists (select 1 from public.riders where profile_id = p_rider and kind <> 'employee') then
      raise exception 'NOT_A_FREELANCE_RIDER' using errcode = 'check_violation';
    end if;
    select c.currency, s.rider_deposit_max_minor into cur, cap from public.riders r
    join public.nodes n on n.id = r.home_node_id join public.cities ci on ci.id = n.city_id
    join public.countries c on c.code = ci.country_code join public.money_settings s on s.country_code = ci.country_code
    where r.profile_id = p_rider;
    if private.deposit_held_minor(null, p_rider) + p_amount_minor > cap then
      raise exception 'MORE_THAN_DEPOSIT_MAX' using errcode = 'check_violation';
    end if;
  end if;
  jid := private.post_journal('security_deposit', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', cur), 'amount', p_amount_minor),
    jsonb_build_object('account', case when p_node is not null
      then private.ledger_account('SECURITY_DEPOSIT', cur, p_node => p_node)
      else private.ledger_account('SECURITY_DEPOSIT', cur, p_rider => p_rider) end, 'amount', -p_amount_minor)),
    null, ref, null, 'security_deposit:' || ref);
  insert into public.security_deposits (node_id, rider_id, amount_minor, currency, bank_reference, received_by, journal_id)
  values (p_node, p_rider, p_amount_minor, cur, ref, me, jid) returning * into d;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'security_deposit_received', case when p_node is not null then 'node' else 'rider' end,
    coalesce(p_node, p_rider)::text, jsonb_build_object('amount', p_amount_minor, 'ref', ref));
  return to_jsonb(d) || jsonb_build_object('repeat', false);
end $$;

-- A freelance rider's own limits (rider app) or any rider's (staff at his hub, finance).
create function public.rider_cash_limits(p_rider uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r uuid := coalesce(p_rider, (select auth.uid()));
  home uuid;
begin
  select home_node_id into home from public.riders where profile_id = r;
  if home is null then
    raise exception 'NOT_A_RIDER' using errcode = 'no_data_found';
  end if;
  if r <> (select auth.uid()) and not private.can_work_node(home)
     and not private.has_any_role(array['finance', 'admin', 'super_admin']::public.app_role[]) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return coalesce(private.rider_limits(r), jsonb_build_object('level', null, 'employee', true))
    || jsonb_build_object('cash_in_hand_minor', private.rider_cash_minor(r),
         'cod_out_minor', (select coalesce(sum(cod_amount_minor), 0) from public.parcels
                           where assigned_rider_id = r and state = 'OUT_FOR_DELIVERY'));
end $$;

revoke all on function public.record_security_deposit(uuid, uuid, bigint, text), public.rider_cash_limits(uuid) from public, anon;
grant execute on function public.record_security_deposit(uuid, uuid, bigint, text), public.rider_cash_limits(uuid) to authenticated;

create or replace function public.dispatch_for_delivery(p_node uuid, p_rider uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
  lim jsonb;
  exposure bigint;
  parcels_out int;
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
  -- ADR 0019: freelance riders carry COD only up to their level or deposit, and new riders 10 parcels.
  lim := private.rider_limits(p_rider);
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
      if lim is not null then
        select coalesce(sum(x.cod_amount_minor), 0), count(*) into exposure, parcels_out
        from public.parcels x where x.assigned_rider_id = p_rider and x.state = 'OUT_FOR_DELIVERY';
        exposure := exposure + private.rider_cash_minor(p_rider);
        if (lim ->> 'parcel_cap') is not null and parcels_out + 1 > (lim ->> 'parcel_cap')::int then
          raise exception 'RIDER_PARCEL_CAP';
        end if;
        if exposure + coalesce(p.cod_amount_minor, 0) > (lim ->> 'cash_limit_minor')::bigint then
          raise exception 'RIDER_COD_OVER_LIMIT';
        end if;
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
  -- ADR 0019: no commission is paid out until the partner's security deposit is held in full.
  if private.deposit_held_minor(p_node, null) < (select s.partner_deposit_minor from public.money_settings s
      join public.cities ci on ci.country_code = s.country_code join public.nodes n on n.city_id = ci.id where n.id = p_node) then
    raise exception 'DEPOSIT_DUE' using errcode = 'check_violation';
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

create or replace function public.partner_settlement_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_finance();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'node_id', n.id, 'code', n.code, 'name', n.name, 'type', n.type, 'city', c.name,
      'owed_minor', private.partner_payable_minor(n.id),
      'cash_held_minor', private.node_cash_minor(n.id),
      'deposit_held_minor', private.deposit_held_minor(n.id, null),
      'deposit_due_minor', greatest(0, (select s.partner_deposit_minor from public.money_settings s
        join public.cities ci on ci.country_code = s.country_code where ci.id = n.city_id) - private.deposit_held_minor(n.id, null)),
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
