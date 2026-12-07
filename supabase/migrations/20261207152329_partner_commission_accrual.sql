-- T-143 step 2 (ADR 0015 rates, ADR 0016 ledger): commission accrues per event for partner nodes
-- (nodes created by an approved partner application). Idempotent: one row per node, parcel, kind.
--   Outlet booking: 12% of the delivery fee before tax, rounded down (walk-in parcels booked at a
--                   franchise outlet, posted when the counter payment is recorded)
--   Hub handling:   Rs 15 per parcel received at a partner hub (once per parcel per hub)
--   Both:           Dr COMMISSION_EXPENSE   Cr PARTNER_PAYABLE (that node)
-- COD handover at an outlet (Rs 20) is defined here but accrues only once outlets hand over COD
-- parcels to buyers (not built yet).

create table public.partner_rates (
  country_code  char(2) not null references public.countries (code),
  kind          text not null check (kind in ('outlet_booking_bps', 'outlet_cod_handover', 'hub_handling')),
  value         bigint not null check (value >= 0),
  primary key (country_code, kind)
);
alter table public.partner_rates enable row level security;
create policy partner_rates_read on public.partner_rates for select to authenticated using (true);
insert into public.partner_rates (country_code, kind, value) values
  ('PK', 'outlet_booking_bps', 1200),   -- 12.00% (ADR 0015)
  ('PK', 'outlet_cod_handover', 2000),  -- Rs 20
  ('PK', 'hub_handling', 1500);         -- Rs 15

create table public.partner_commissions (
  id            bigint generated always as identity primary key,
  node_id       uuid not null references public.nodes (id),
  parcel_id     uuid not null references public.parcels (id),
  kind          text not null check (kind in ('outlet_booking', 'outlet_cod_handover', 'hub_handling')),
  base_minor    bigint,
  amount_minor  bigint not null check (amount_minor >= 0),
  currency      char(3) not null,
  journal_id    bigint references public.journals (id),
  created_at    timestamptz not null default now(),
  unique (node_id, parcel_id, kind)
);
create index partner_commissions_node_idx on public.partner_commissions (node_id, created_at desc);
create trigger partner_commissions_append_only before update or delete on public.partner_commissions
  for each row execute function private.forbid_update_delete();
alter table public.partner_commissions enable row level security;
create policy partner_commissions_read on public.partner_commissions for select to authenticated using (
  (select private.can_work_node(node_id)) or (select private.has_any_role(array['finance']::public.app_role[])));

create function private.is_partner_node(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.partner_applications a where a.node_id = p_node and a.status = 'APPROVED');
$$;

create function private.accrue_partner_commission(
  p_node uuid, p_parcel uuid, p_kind text, p_base bigint, p_amount bigint, p_currency char(3)
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  jid bigint;
begin
  if p_amount <= 0 or exists (select 1 from public.partner_commissions
                              where node_id = p_node and parcel_id = p_parcel and kind = p_kind) then
    return;
  end if;
  jid := private.post_journal('partner_commission', p_currency, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('COMMISSION_EXPENSE', p_currency), 'amount', p_amount),
    jsonb_build_object('account', private.ledger_account('PARTNER_PAYABLE', p_currency, p_node => p_node), 'amount', -p_amount)),
    p_parcel, p_kind, null, 'commission:' || p_kind || ':' || p_node::text || ':' || p_parcel::text);
  insert into public.partner_commissions (node_id, parcel_id, kind, base_minor, amount_minor, currency, journal_id)
  values (p_node, p_parcel, p_kind, p_base, p_amount, p_currency, jid)
  on conflict (node_id, parcel_id, kind) do nothing;
end $$;

-- Outlet booking: when a counter payment is recorded for a walk-in parcel at a partner outlet.
create function private.commission_on_counter_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
  ntype public.node_type;
  bps bigint;
  base bigint;
begin
  select type into ntype from public.nodes where id = new.node_id;
  if ntype <> 'franchise_outlet' or not private.is_partner_node(new.node_id) then
    return new;
  end if;
  select * into p from public.parcels where id = new.parcel_id;
  if p.booked_via <> 'counter' then
    return new;
  end if;
  select value into bps from public.partner_rates where country_code = p.country_code and kind = 'outlet_booking_bps';
  base := new.amount_minor - coalesce((p.price_quote ->> 'tax_minor')::bigint, 0);
  perform private.accrue_partner_commission(new.node_id, p.id, 'outlet_booking', base,
    (base * coalesce(bps, 0)) / 10000, new.currency);
  return new;
end $$;
create trigger counter_tx_partner_commission after insert on public.counter_transactions
  for each row execute function private.commission_on_counter_payment();

-- Hub handling: first scan-in of a parcel at a partner hub.
create function private.commission_on_hub_scan() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ntype public.node_type;
  amt bigint;
  cc char(2);
  cur char(3);
begin
  if new.event_type <> 'hub_scan_in' or new.node_id is null then
    return new;
  end if;
  select type into ntype from public.nodes where id = new.node_id;
  if ntype <> 'city_hub' or not private.is_partner_node(new.node_id) then
    return new;
  end if;
  select country_code, currency into cc, cur from public.parcels where id = new.parcel_id;
  select value into amt from public.partner_rates where country_code = cc and kind = 'hub_handling';
  perform private.accrue_partner_commission(new.node_id, new.parcel_id, 'hub_handling', null, coalesce(amt, 0), cur);
  return new;
end $$;
create trigger parcel_events_partner_commission after insert on public.parcel_events
  for each row execute function private.commission_on_hub_scan();

-- What a partner node has earned and is owed (staff of that node, or finance).
create function public.partner_earnings(p_node uuid, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  f date := coalesce(p_from, date_trunc('month', private.pk_now())::date);
  t date := coalesce(p_to, private.pk_now()::date);
begin
  if not (private.can_work_node(p_node) or private.has_any_role(array['finance']::public.app_role[])) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'from', f, 'to', t,
    'by_kind', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('parcels', n, 'amount_minor', amt)), '{}'::jsonb)
                from (select kind, count(*) n, sum(amount_minor) amt from public.partner_commissions
                      where node_id = p_node and (created_at at time zone 'Asia/Karachi')::date between f and t
                      group by kind) s),
    'payable_minor', (select -coalesce(sum(e.amount_minor), 0) from public.ledger_entries e
                      join public.ledger_accounts a on a.id = e.account_id
                      where a.type = 'PARTNER_PAYABLE' and a.node_id = p_node));
end $$;

revoke all on function private.is_partner_node(uuid), private.accrue_partner_commission(uuid, uuid, text, bigint, bigint, char),
  private.commission_on_counter_payment(), private.commission_on_hub_scan() from public, anon, authenticated;
revoke all on function public.partner_earnings(uuid, date, date) from public, anon;
grant execute on function public.partner_earnings(uuid, date, date) to authenticated;
