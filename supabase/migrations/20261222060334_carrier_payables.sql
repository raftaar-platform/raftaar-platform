-- T-155 (founder decision 22 Dec 2026, ADR 0034): carriers are paid from the company bank
-- account. Bus companies by their contract terms; truck and van owners once the load is
-- delivered to our hub. What we owe is booked when the manifest ARRIVES (or, for a monthly hold,
-- when the month ends); a load with a shortage or broken seal is held until resolved.
--   Accrual: Dr LINEHAUL_EXPENSE / Cr CARRIER_PAYABLE      Payment: Dr CARRIER_PAYABLE / Cr COMPANY_BANK
alter type public.ledger_account_type add value if not exists 'CARRIER_PAYABLE';
alter type public.ledger_account_type add value if not exists 'LINEHAUL_EXPENSE';

create table public.carrier_bill_lines (
  id           uuid primary key default gen_random_uuid(),
  operator_id  uuid not null references public.transport_operators (id),
  contract_id  uuid not null references public.carrier_contracts (id),
  manifest_id  uuid unique references public.manifests (id),
  kind         text not null check (kind in ('BOX', 'TRIP', 'RENT')),
  period_month date,
  quantity     int not null default 1 check (quantity > 0),
  amount_minor bigint not null check (amount_minor > 0),
  held         boolean not null default false,
  hold_reason  text,
  released_by  uuid references public.profiles (id),
  released_at  timestamptz,
  created_at   timestamptz not null default now(),
  check ((kind = 'RENT') = (period_month is not null and manifest_id is null)),
  unique (contract_id, period_month)
);
create index carrier_bill_lines_operator_idx on public.carrier_bill_lines (operator_id, created_at);
alter table public.carrier_bill_lines enable row level security;
create policy carrier_bill_lines_finance on public.carrier_bill_lines for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.carrier_bill_lines to authenticated;

create table public.carrier_payments (
  id           uuid primary key default gen_random_uuid(),
  operator_id  uuid not null references public.transport_operators (id),
  amount_minor bigint not null check (amount_minor > 0),
  method       text not null check (method in ('bank_transfer', 'raast', 'jazzcash', 'easypaisa', 'cheque')),
  reference    text not null check (reference ~ '^[A-Za-z0-9/ -]{4,40}$'),
  paid_on      date not null,
  status       text not null default 'PENDING' check (status in ('PENDING', 'POSTED')),
  recorded_by  uuid not null references public.profiles (id),
  approved_by  uuid references public.profiles (id),
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (approved_by is null or approved_by <> recorded_by)
);
alter table public.carrier_payments enable row level security;
create policy carrier_payments_finance on public.carrier_payments for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.carrier_payments to authenticated;

create function private.post_carrier_line(l public.carrier_bill_lines) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.post_journal('carrier_accrual', 'PKR', jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('LINEHAUL_EXPENSE', 'PKR'), 'amount', l.amount_minor),
    jsonb_build_object('account', private.ledger_account('CARRIER_PAYABLE', 'PKR'), 'amount', -l.amount_minor)
  ), null, l.kind || ':' || coalesce(l.manifest_id::text, l.period_month::text), 'carrier ' || l.kind,
  'carrier_line:' || l.id::text);
end $$;
revoke all on function private.post_carrier_line(public.carrier_bill_lines) from public;

-- Book per-crate and per-trip charges when the manifest arrives at our hub.
create function private.manifests_accrue_carrier() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.carrier_contracts; n int; amt bigint; l public.carrier_bill_lines; held boolean;
begin
  if new.carrier_contract_id is null then return null; end if;
  select * into c from public.carrier_contracts where id = new.carrier_contract_id;
  if c.type = 'MONTHLY_HOLD' then return null; end if;
  select count(*) into n from public.manifest_crates where manifest_id = new.id;
  amt := case c.type when 'PER_BOX' then c.box_rate_minor * n else new.trip_amount_minor end;
  if coalesce(amt, 0) <= 0 then return null; end if;
  held := exists (select 1 from public.linehaul_exceptions x join public.manifest_crates mc on mc.crate_id = x.crate_id
                  where mc.manifest_id = new.id and x.resolved_at is null);
  insert into public.carrier_bill_lines (operator_id, contract_id, manifest_id, kind, quantity, amount_minor, held, hold_reason)
  values (c.operator_id, c.id, new.id, case c.type when 'PER_BOX' then 'BOX' else 'TRIP' end,
          case c.type when 'PER_BOX' then greatest(n, 1) else 1 end, amt, held,
          case when held then 'Shortage or seal problem on arrival' end)
  on conflict (manifest_id) do nothing
  returning * into l;
  if l.id is not null then perform private.post_carrier_line(l); end if;
  return null;
end $$;
create trigger manifests_accrue_carrier after update of status on public.manifests
  for each row when (new.status = 'ARRIVED' and old.status is distinct from new.status)
  execute function private.manifests_accrue_carrier();

-- Book a month's hold rent (pro-rated by active days). Runs on the 1st for the month before.
create function private.accrue_carrier_rent(p_month date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  days int := m1 - m0;
  c public.carrier_contracts; amt bigint; l public.carrier_bill_lines; k int := 0;
begin
  for c in select * from public.carrier_contracts where type = 'MONTHLY_HOLD' and approved_at is not null loop
    amt := round(c.monthly_rent_minor::numeric
      * greatest(0, least(coalesce(c.valid_to, m1 - 1), m1 - 1) - greatest(c.valid_from, m0) + 1) / days);
    continue when amt <= 0;
    insert into public.carrier_bill_lines (operator_id, contract_id, kind, period_month, amount_minor)
    values (c.operator_id, c.id, 'RENT', m0, amt)
    on conflict (contract_id, period_month) do nothing returning * into l;
    if l.id is not null then perform private.post_carrier_line(l); k := k + 1; l := null; end if;
  end loop;
  return k;
end $$;
revoke all on function private.accrue_carrier_rent(date) from public;
select cron.schedule('carrier-rent', '15 19 1 * *',
  $c$select private.accrue_carrier_rent((private.pk_now() - interval '1 month')::date)$c$);

-- Payable per carrier: booked and not held, minus payments posted or waiting for approval.
create function private.carrier_payable_minor(p_operator uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(amount_minor) from public.carrier_bill_lines where operator_id = p_operator and not held), 0)
       - coalesce((select sum(amount_minor) from public.carrier_payments where operator_id = p_operator), 0);
$$;
revoke all on function private.carrier_payable_minor(uuid) from public;

create function public.release_carrier_line(p_line uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.carrier_bill_lines;
begin
  perform private.require_contract_admin();
  select * into l from public.carrier_bill_lines where id = p_line for update;
  if l.id is null then return 'not_found'; end if;
  if not l.held then return 'not_held'; end if;
  update public.carrier_bill_lines set held = false, released_by = (select auth.uid()), released_at = now() where id = l.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'carrier.line_released', 'carrier_bill_line', l.id::text, jsonb_build_object('amount_minor', l.amount_minor));
  return 'ok';
end $$;

create function public.record_carrier_payment(p_operator uuid, p_amount_minor bigint, p_method text, p_reference text, p_paid_on date)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_contract_admin();
  if not exists (select 1 from public.transport_operators where id = p_operator) then return 'not_found'; end if;
  if coalesce(p_amount_minor, 0) <= 0 then return 'amount'; end if;
  if p_method not in ('bank_transfer', 'raast', 'jazzcash', 'easypaisa', 'cheque') then return 'method'; end if;
  if coalesce(p_reference, '') !~ '^[A-Za-z0-9/ -]{4,40}$' then return 'reference'; end if;
  if p_paid_on is null or p_paid_on > current_date + 1 then return 'date'; end if;
  if p_amount_minor > private.carrier_payable_minor(p_operator) then return 'more_than_owed'; end if;
  insert into public.carrier_payments (operator_id, amount_minor, method, reference, paid_on, recorded_by)
  values (p_operator, p_amount_minor, p_method, p_reference, p_paid_on, (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'carrier.payment_recorded', 'transport_operator', p_operator::text,
    jsonb_build_object('amount_minor', p_amount_minor, 'reference', p_reference));
  return 'ok';
end $$;

create function public.approve_carrier_payment(p_payment uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.carrier_payments;
begin
  perform private.require_contract_admin();
  select * into p from public.carrier_payments where id = p_payment for update;
  if p.id is null then return 'not_found'; end if;
  if p.status <> 'PENDING' then return 'not_pending'; end if;
  if p.recorded_by = (select auth.uid()) then return 'same_person'; end if;
  update public.carrier_payments set status = 'POSTED', approved_by = (select auth.uid()), approved_at = now() where id = p.id;
  perform private.post_journal('carrier_payment', 'PKR', jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('CARRIER_PAYABLE', 'PKR'), 'amount', p.amount_minor),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', 'PKR'), 'amount', -p.amount_minor)
  ), null, p.reference, 'carrier payment', 'carrier_payment:' || p.id::text);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'carrier.payment_posted', 'carrier_payment', p.id::text, jsonb_build_object('amount_minor', p.amount_minor));
  return 'ok';
end $$;

create function public.carrier_payables() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_contract_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('operator_id', o.id, 'operator', o.name, 'kind', o.kind,
      'booked_minor', x.booked, 'held_minor', x.held, 'paid_minor', x.paid, 'pending_minor', x.pending,
      'to_pay_minor', x.booked - x.held - x.paid - x.pending) order by o.name)
    from public.transport_operators o
    cross join lateral (select
      coalesce((select sum(amount_minor) from public.carrier_bill_lines where operator_id = o.id), 0) booked,
      coalesce((select sum(amount_minor) from public.carrier_bill_lines where operator_id = o.id and held), 0) held,
      coalesce((select sum(amount_minor) from public.carrier_payments where operator_id = o.id and status = 'POSTED'), 0) paid,
      coalesce((select sum(amount_minor) from public.carrier_payments where operator_id = o.id and status = 'PENDING'), 0) pending) x
    where x.booked > 0 or x.paid > 0), '[]'::jsonb);
end $$;

revoke all on function public.release_carrier_line(uuid), public.record_carrier_payment(uuid, bigint, text, text, date),
  public.approve_carrier_payment(uuid), public.carrier_payables() from public, anon;
grant execute on function public.release_carrier_line(uuid), public.record_carrier_payment(uuid, bigint, text, text, date),
  public.approve_carrier_payment(uuid), public.carrier_payables() to authenticated;
