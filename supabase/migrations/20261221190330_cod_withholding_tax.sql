-- T-175 (founder decision 22 Dec 2026, ADR 0033): income tax withheld on COD for e-commerce
-- sellers at the official rates: 2% for sellers on FBR's Active Taxpayers List, 4% otherwise
-- (Income Tax Ordinance s.6A, Finance Acts 2025-2026). The courier deducts it before paying the
-- seller and deposits it with FBR. Rates live in withholding_rules (no hard-coded rate).
--   Journal at delivery: Dr SELLER_PAYABLE wht   Cr WHT_PAYABLE wht
-- Applies to parcels booked by sellers (portal, API, marketplace), not to counter walk-ins.

alter type public.ledger_account_type add value if not exists 'WHT_PAYABLE';

alter table public.sellers
  add column ntn text check (ntn is null or ntn ~ '^[0-9]{7}(-?[0-9])?$|^[0-9]{13}$'),
  add column atl_status text not null default 'UNKNOWN' check (atl_status in ('ACTIVE', 'NOT_ACTIVE', 'UNKNOWN')),
  add column atl_checked_at timestamptz,
  add column atl_checked_by uuid references public.profiles (id);
comment on column public.sellers.atl_status is
  'FBR Active Taxpayers List status, checked by finance. UNKNOWN is treated as not active (higher rate).';

create table public.withholding_rules (
  id               uuid primary key default gen_random_uuid(),
  country_code     char(2) not null references public.countries (code),
  kind             text not null check (kind in ('income_tax', 'sales_tax')),
  name             text not null,
  atl_rate_bps     int not null check (atl_rate_bps between 0 and 2000),
  non_atl_rate_bps int not null check (non_atl_rate_bps between 0 and 2000),
  effective_from   date not null,
  effective_to     date,
  source_url       text not null check (source_url ~ '^https://'),
  notes            text,
  created_at       timestamptz not null default now(),
  check (effective_to is null or effective_to > effective_from)
);
alter table public.withholding_rules enable row level security;
create policy withholding_rules_read on public.withholding_rules for select to authenticated using (true);
grant select on public.withholding_rules to authenticated;

insert into public.withholding_rules (country_code, kind, name, atl_rate_bps, non_atl_rate_bps, effective_from, source_url, notes)
values ('PK', 'income_tax', 'Income tax on COD for digitally ordered goods (s.6A)', 200, 400, date '2026-12-22',
  'https://kpmg.com/us/en/taxnewsflash/news/2025/11/tnf-pakistan-withholding-tax-and-filing-requirements-for-digitally-ordered-goods.html',
  'S.R.O. 1429(I)/2025; Tax Year 2027 rates 2% ATL / 4% non-ATL. Founder decision 22 Dec 2026.');

create table public.cod_withholdings (
  id           bigint generated always as identity primary key,
  parcel_id    uuid not null references public.parcels (id),
  rule_id      uuid not null references public.withholding_rules (id),
  seller_id    uuid not null references public.sellers (id),
  kind         text not null,
  base_minor   bigint not null check (base_minor > 0),
  atl_status   text not null,
  rate_bps     int not null,
  amount_minor bigint not null check (amount_minor >= 0),
  created_at   timestamptz not null default now(),
  unique (parcel_id, rule_id)
);
create index cod_withholdings_seller_idx on public.cod_withholdings (seller_id, created_at);
alter table public.cod_withholdings enable row level security;
create policy cod_withholdings_read on public.cod_withholdings for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[])));
grant select on public.cod_withholdings to authenticated;

-- Withhold when a seller's COD parcel is delivered.
create function private.parcels_post_withholding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.withholding_rules%rowtype;
  v_atl text;
  v_rate int;
  v_amount bigint;
begin
  if new.cod_amount_minor <= 0 or new.booked_via = 'counter' then return null; end if;
  select atl_status into v_atl from public.sellers where id = new.seller_id;
  for r in
    select * from public.withholding_rules w
    where w.country_code = new.country_code
      and w.effective_from <= (now() at time zone 'Asia/Karachi')::date
      and (w.effective_to is null or w.effective_to > (now() at time zone 'Asia/Karachi')::date)
  loop
    v_rate := case when v_atl = 'ACTIVE' then r.atl_rate_bps else r.non_atl_rate_bps end;
    v_amount := round(new.cod_amount_minor * v_rate / 10000.0);
    insert into public.cod_withholdings (parcel_id, rule_id, seller_id, kind, base_minor, atl_status, rate_bps, amount_minor)
    values (new.id, r.id, new.seller_id, r.kind, new.cod_amount_minor, coalesce(v_atl, 'UNKNOWN'), v_rate, v_amount)
    on conflict (parcel_id, rule_id) do nothing;
    if found and v_amount > 0 then
      perform private.post_journal('cod_withholding', new.currency, jsonb_build_array(
        jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id), 'amount', v_amount),
        jsonb_build_object('account', private.ledger_account('WHT_PAYABLE', new.currency), 'amount', -v_amount)
      ), new.id, new.awb, r.kind || ' ' || v_rate || ' bps', 'wht:' || new.id::text || ':' || r.id::text);
    end if;
  end loop;
  return null;
end $$;
create trigger parcels_post_withholding after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from new.state)
  execute function private.parcels_post_withholding();

-- The seller's net for a parcel now also subtracts the tax withheld on it.
create or replace function private.parcel_seller_net(p public.parcels) returns bigint
language sql stable security definer set search_path = '' as $$
  select case
    when p.state = 'DELIVERED' then
      p.cod_amount_minor - p.delivery_fee_minor
        - coalesce((p.price_breakdown ->> 'cod_fee_minor')::bigint, 0)
        - coalesce((p.price_breakdown ->> 'insurance_minor')::bigint, 0)
        - coalesce((p.price_breakdown ->> 'tax_minor')::bigint, 0)
        - coalesce((select sum(w.amount_minor) from public.cod_withholdings w where w.parcel_id = p.id), 0)
    when p.state = 'RTO_DELIVERED' then -p.delivery_fee_minor
    else 0
  end
$$;

-- Finance records a seller's NTN and Active Taxpayers List status (checked on FBR's ATL).
create function public.set_seller_tax_status(p_seller uuid, p_ntn text, p_atl_status text) returns text
language plpgsql security definer set search_path = '' as $$
declare old_row public.sellers%rowtype; v_ntn text := nullif(regexp_replace(coalesce(p_ntn, ''), '\s', '', 'g'), '');
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FINANCE_OR_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_atl_status not in ('ACTIVE', 'NOT_ACTIVE', 'UNKNOWN') then return 'status'; end if;
  if v_ntn is not null and v_ntn !~ '^[0-9]{7}(-?[0-9])?$|^[0-9]{13}$' then return 'ntn'; end if;
  if p_atl_status = 'ACTIVE' and v_ntn is null then return 'ntn_required'; end if;
  select * into old_row from public.sellers where id = p_seller for update;
  if old_row.id is null then return 'not_found'; end if;
  update public.sellers set ntn = v_ntn, atl_status = p_atl_status, atl_checked_at = now(),
    atl_checked_by = (select auth.uid()) where id = p_seller;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'seller.tax_status', 'seller', p_seller::text,
    jsonb_build_object('ntn', old_row.ntn, 'atl', old_row.atl_status),
    jsonb_build_object('ntn', v_ntn, 'atl', p_atl_status));
  return 'ok';
end $$;
revoke all on function public.set_seller_tax_status(uuid, text, text) from public, anon;
grant execute on function public.set_seller_tax_status(uuid, text, text) to authenticated;

-- Statement for FBR (quarterly statement of tax deducted) and the WHT_PAYABLE balance.
create function public.wht_statement(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'FINANCE_OR_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(x order by x ->> 'seller') from (
      select jsonb_build_object('seller_id', s.id, 'seller', s.business_name, 'ntn', s.ntn, 'atl', w.atl_status,
        'kind', w.kind, 'rate_bps', w.rate_bps, 'parcels', count(*), 'gross_minor', sum(w.base_minor),
        'withheld_minor', sum(w.amount_minor)) x
      from public.cod_withholdings w join public.sellers s on s.id = w.seller_id
      where (w.created_at at time zone 'Asia/Karachi')::date between p_from and p_to
      group by s.id, s.business_name, s.ntn, w.atl_status, w.kind, w.rate_bps) q), '[]'::jsonb),
    'total_withheld_minor', coalesce((select sum(amount_minor) from public.cod_withholdings
      where (created_at at time zone 'Asia/Karachi')::date between p_from and p_to), 0),
    'payable_balance_minor', coalesce((select -sum(le.amount_minor) from public.ledger_entries le
      join public.ledger_accounts la on la.id = le.account_id where la.type = 'WHT_PAYABLE'), 0));
end $$;
revoke all on function public.wht_statement(date, date) from public, anon;
grant execute on function public.wht_statement(date, date) to authenticated;
