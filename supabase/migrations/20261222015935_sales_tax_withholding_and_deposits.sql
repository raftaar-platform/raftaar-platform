-- T-176 (founder, 22 Dec 2026: "add them now"; ADR 0033 follow-up)
-- 1. Sales tax withheld by the courier on COD for digitally ordered goods: 2% of the gross value
--    (Sales Tax Act 1990, Eleventh Schedule, as amended by the Finance Act 2025; FBR Circular
--    No. 02 of 2025-26). Same for every seller: sellers must be sales-tax registered anyway.
insert into public.withholding_rules (country_code, kind, name, atl_rate_bps, non_atl_rate_bps, effective_from, source_url, notes)
values ('PK', 'sales_tax', 'Sales tax on COD for digitally ordered goods (Eleventh Schedule)', 200, 200, date '2026-12-22',
  'https://download1.fbr.gov.pk/Docs/202584118361586CircularNO02of2025-26SalesTax%26FederalExcise.pdf',
  'Courier is the withholding agent; monthly statement to FBR and a deduction certificate to the seller.');

-- 2. Deposits of withheld tax with FBR (CPR = computerised payment receipt). Finance records,
--    a second finance or admin person approves; approval posts Dr WHT_PAYABLE / Cr COMPANY_BANK.
create table public.wht_deposits (
  id           uuid primary key default gen_random_uuid(),
  country_code char(2) not null references public.countries (code) default 'PK',
  kind         text not null check (kind in ('income_tax', 'sales_tax')),
  period_from  date not null,
  period_to    date not null,
  cpr_number   text not null unique check (cpr_number ~ '^[A-Za-z0-9-]{6,40}$'),
  amount_minor bigint not null check (amount_minor > 0),
  deposited_on date not null,
  status       text not null default 'PENDING' check (status in ('PENDING', 'POSTED')),
  recorded_by  uuid not null references public.profiles (id),
  approved_by  uuid references public.profiles (id),
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (period_to >= period_from),
  check (approved_by is null or approved_by <> recorded_by)
);
alter table public.wht_deposits enable row level security;
create policy wht_deposits_finance on public.wht_deposits for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.wht_deposits to authenticated;

create function private.wht_outstanding_minor(p_kind text) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(amount_minor) from public.cod_withholdings where kind = p_kind), 0)
       - coalesce((select sum(amount_minor) from public.wht_deposits where kind = p_kind and status = 'POSTED'), 0);
$$;
revoke all on function private.wht_outstanding_minor(text) from public;

create function public.record_wht_deposit(p_kind text, p_from date, p_to date, p_cpr text, p_amount_minor bigint, p_deposited_on date)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FINANCE_OR_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_kind not in ('income_tax', 'sales_tax') then return 'kind'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_deposited_on is null or p_deposited_on > current_date + 1 then return 'dates'; end if;
  if coalesce(p_cpr, '') !~ '^[A-Za-z0-9-]{6,40}$' then return 'cpr'; end if;
  if coalesce(p_amount_minor, 0) <= 0 then return 'amount'; end if;
  if p_amount_minor > private.wht_outstanding_minor(p_kind) then return 'more_than_withheld'; end if;
  if exists (select 1 from public.wht_deposits where cpr_number = p_cpr) then return 'duplicate'; end if;
  insert into public.wht_deposits (kind, period_from, period_to, cpr_number, amount_minor, deposited_on, recorded_by)
  values (p_kind, p_from, p_to, p_cpr, p_amount_minor, p_deposited_on, (select auth.uid()));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'wht.deposit_recorded', 'wht_deposit', p_cpr,
    jsonb_build_object('kind', p_kind, 'amount_minor', p_amount_minor, 'from', p_from, 'to', p_to));
  return 'ok';
end $$;
revoke all on function public.record_wht_deposit(text, date, date, text, bigint, date) from public, anon;
grant execute on function public.record_wht_deposit(text, date, date, text, bigint, date) to authenticated;

create function public.approve_wht_deposit(p_deposit uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.wht_deposits;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FINANCE_OR_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into d from public.wht_deposits where id = p_deposit for update;
  if d.id is null then return 'not_found'; end if;
  if d.status <> 'PENDING' then return 'not_pending'; end if;
  if d.recorded_by = (select auth.uid()) then return 'same_person'; end if;
  if d.amount_minor > private.wht_outstanding_minor(d.kind) then return 'more_than_withheld'; end if;
  update public.wht_deposits set status = 'POSTED', approved_by = (select auth.uid()), approved_at = now() where id = d.id;
  perform private.post_journal('wht_deposit', 'PKR', jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('WHT_PAYABLE', 'PKR'), 'amount', d.amount_minor),
    jsonb_build_object('account', private.ledger_account('COMPANY_BANK', 'PKR'), 'amount', -d.amount_minor)
  ), null, d.cpr_number, d.kind || ' deposited with FBR', 'wht_deposit:' || d.id::text);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'wht.deposit_posted', 'wht_deposit', d.cpr_number,
    jsonb_build_object('kind', d.kind, 'amount_minor', d.amount_minor));
  return 'ok';
end $$;
revoke all on function public.approve_wht_deposit(uuid) from public, anon;
grant execute on function public.approve_wht_deposit(uuid) to authenticated;

-- 3. Statement now also shows, per kind, what was withheld and what is still to deposit.
create or replace function public.wht_statement(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FINANCE_OR_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(x order by x ->> 'seller', x ->> 'kind') from (
      select jsonb_build_object('seller_id', s.id, 'seller', s.business_name, 'ntn', s.ntn, 'atl', w.atl_status,
        'kind', w.kind, 'rate_bps', w.rate_bps, 'parcels', count(*), 'gross_minor', sum(w.base_minor),
        'withheld_minor', sum(w.amount_minor)) x
      from public.cod_withholdings w join public.sellers s on s.id = w.seller_id
      where (w.created_at at time zone 'Asia/Karachi')::date between p_from and p_to
      group by s.id, s.business_name, s.ntn, w.atl_status, w.kind, w.rate_bps) q), '[]'::jsonb),
    'total_withheld_minor', coalesce((select sum(amount_minor) from public.cod_withholdings
      where (created_at at time zone 'Asia/Karachi')::date between p_from and p_to), 0),
    'by_kind', (select jsonb_object_agg(k, jsonb_build_object(
        'withheld_minor', coalesce((select sum(amount_minor) from public.cod_withholdings
           where kind = k and (created_at at time zone 'Asia/Karachi')::date between p_from and p_to), 0),
        'outstanding_minor', private.wht_outstanding_minor(k)))
      from unnest(array['income_tax', 'sales_tax']) k),
    'payable_balance_minor', coalesce((select -sum(le.amount_minor) from public.ledger_entries le
      join public.ledger_accounts la on la.id = le.account_id where la.type = 'WHT_PAYABLE'), 0));
end $$;
