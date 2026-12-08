-- T-032 seller payouts (design note docs/design/payout-calculator.md, founder approval 30 Nov 2026).
--
-- Rules:
--   1. Charges: delivery fee, COD fee, insurance and tax are deducted (posted at delivery, PR #37).
--   2. A COD parcel becomes payable once the rider's cash for it is deposited at a hub. Deposits
--      clear a rider's COD parcels in delivery order (first delivered, first cleared). Payout is
--      due 24 hours after the batch is made (target), 48 hours at most (money_settings).
--   3. Returned parcels (RTO_DELIVERED): the original delivery fee is charged as a return fee.
--   4. Negative balance: carried into the next payout automatically (negative items are included);
--      balances still owed after 30 days are listed for an invoice.
--   5. Holds: open disputes (already built) and a seller hold date (set for new high-risk sellers).
--   6. Minimum payout Rs 500; smaller balances wait for the next batch.

alter table public.money_settings
  add column payout_min_minor bigint not null default 50000 check (payout_min_minor >= 0),
  add column negative_invoice_days int not null default 30 check (negative_invoice_days > 0);

alter table public.sellers add column payout_hold_until timestamptz;
comment on column public.sellers.payout_hold_until is
  'Payouts wait until this time (new high-risk sellers: 7 days). Set by risk rules or finance.';

-- What the seller is owed for one parcel (negative = seller owes us).
create function private.parcel_seller_net(p public.parcels) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when p.state = 'DELIVERED' then
      p.cod_amount_minor - p.delivery_fee_minor
        - coalesce((p.price_breakdown ->> 'cod_fee_minor')::bigint, 0)
        - coalesce((p.price_breakdown ->> 'insurance_minor')::bigint, 0)
        - coalesce((p.price_breakdown ->> 'tax_minor')::bigint, 0)
    when p.state = 'RTO_DELIVERED' then -p.delivery_fee_minor
    else 0
  end
$$;

-- Rule 2: delivered COD parcels whose cash the rider has fully deposited.
create function private.cash_cleared_parcels(p_rider uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with deposited as (
    select coalesce(sum(amount_minor), 0) as total from public.cash_deposits where rider_id = p_rider
  ), ordered as (
    select id, sum(cod_amount_minor) over (order by delivered_at, id) as running
    from public.parcels
    where assigned_rider_id = p_rider and state = 'DELIVERED' and cod_amount_minor > 0
  )
  select o.id from ordered o, deposited d where o.running <= d.total
$$;

-- Parcels ready to go into a payout for one seller, with their amounts.
create function private.payable_items(p_seller uuid)
returns table (parcel_id uuid, amount_minor bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, private.parcel_seller_net(p)
  from public.parcels p
  where p.seller_id = p_seller
    and p.state in ('DELIVERED', 'RTO_DELIVERED')
    and not exists (select 1 from public.payout_items i where i.parcel_id = p.id)
    and not private.parcel_has_open_dispute(p.id)
    and (p.state = 'RTO_DELIVERED' or p.cod_amount_minor = 0
         or p.id in (select private.cash_cleared_parcels(p.assigned_rider_id)))
$$;

-- Rule 3: return fee posted when the parcel is back with the seller.
--   Dr SELLER_PAYABLE delivery_fee   Cr DELIVERY_REVENUE delivery_fee
create function private.parcels_post_return() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.delivery_fee_minor > 0 then
    perform private.post_journal('parcel_returned', new.currency, jsonb_build_array(
      jsonb_build_object('account', private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id),
                         'amount', new.delivery_fee_minor),
      jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', new.currency),
                         'amount', -new.delivery_fee_minor)
    ), new.id, new.awb, null, 'returned:' || new.id::text);
  end if;
  return null;
end $$;
create trigger parcels_post_return after update of state on public.parcels
  for each row when (new.state = 'RTO_DELIVERED' and old.state is distinct from new.state)
  execute function private.parcels_post_return();

-- Finance makes a draft payout for one seller. Returns null when nothing is due yet
-- (hold, balance not positive, or below the minimum). Approval and payment stay maker-checker.
create function public.create_seller_payout(p_seller uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  cfg public.money_settings%rowtype;
  total bigint;
  cur char(3);
  p public.payouts%rowtype;
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'NOT_FINANCE' using errcode = 'insufficient_privilege';
  end if;
  select * into s from public.sellers where id = p_seller for update;
  if s.id is null then raise exception 'SELLER_NOT_FOUND'; end if;
  if s.payout_hold_until is not null and s.payout_hold_until > now() then return null; end if;
  select * into cfg from public.money_settings where country_code = s.country_code;
  select c.currency into cur from public.countries c where c.code = s.country_code;

  select coalesce(sum(i.amount_minor), 0) into total from private.payable_items(p_seller) i;
  if total <= 0 or total < cfg.payout_min_minor then return null; end if;

  insert into public.payouts (seller_id, payout_account_id, currency, amount_minor, due_by)
  values (p_seller,
          (select a.id from public.seller_payout_accounts a where a.seller_id = p_seller and a.is_default limit 1),
          cur, total, now() + make_interval(hours => cfg.payout_target_hours))
  returning * into p;
  insert into public.payout_items (payout_id, parcel_id, amount_minor)
  select p.id, i.parcel_id, i.amount_minor from private.payable_items(p_seller) i;
  return p;
end $$;

-- Rule 4: sellers who still owe us after the invoice window.
create function public.sellers_owing_overdue()
returns table (seller_id uuid, owed_minor bigint, oldest_item_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['finance', 'super_admin']::public.app_role[]) then
    raise exception 'NOT_FINANCE' using errcode = 'insufficient_privilege';
  end if;
  return query
  select p.seller_id, -sum(private.parcel_seller_net(p))::bigint, min(coalesce(p.delivered_at, p.updated_at))
  from public.parcels p
  join public.sellers s on s.id = p.seller_id
  join public.money_settings m on m.country_code = s.country_code
  where p.state in ('DELIVERED', 'RTO_DELIVERED')
    and not exists (select 1 from public.payout_items i where i.parcel_id = p.id)
  group by p.seller_id, m.negative_invoice_days
  having sum(private.parcel_seller_net(p)) < 0
     and min(coalesce(p.delivered_at, p.updated_at)) < now() - make_interval(days => m.negative_invoice_days);
end $$;

revoke all on function public.create_seller_payout(uuid), public.sellers_owing_overdue() from public, anon;
grant execute on function public.create_seller_payout(uuid), public.sellers_owing_overdue() to authenticated;
revoke all on function private.parcel_seller_net(public.parcels), private.cash_cleared_parcels(uuid),
  private.payable_items(uuid) from public, anon, authenticated;
