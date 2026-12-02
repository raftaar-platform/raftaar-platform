-- T-109: what a seller sees about COD money. Read-only; uses the T-032 payout rules as they are
-- (private.parcel_seller_net, private.payable_items) so the page can never disagree with payouts.
--
-- Per parcel stage:
--   waiting_cash  delivered, the rider's cash is not yet deposited at a hub
--   disputed      an open dispute holds it
--   ready         cash deposited; goes into the next payout batch
--   in_payout     in a payout that is drafted or approved
--   paid          in a paid payout (with bank transaction ID)

create function public.my_cod_summary(p_seller uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid := p_seller;
  n int;
  out jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  if sid is null then
    select count(*), min(x::text)::uuid into n, sid from private.my_seller_ids() x;
    if n <> 1 then
      raise exception 'CHOOSE_SELLER' using errcode = 'check_violation';
    end if;
  elsif sid not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;

  with ready as (select parcel_id, amount_minor from private.payable_items(sid)),
  recent as (
    select p.*, private.parcel_seller_net(p) as net,
      (select po.status from public.payout_items i join public.payouts po on po.id = i.payout_id
        where i.parcel_id = p.id and po.status <> 'CANCELLED' order by po.created_at desc limit 1) as payout_status
    from public.parcels p
    where p.seller_id = sid and p.state in ('DELIVERED', 'RTO_DELIVERED')
    order by coalesce(p.delivered_at, p.updated_at) desc
    limit 50
  )
  select jsonb_build_object(
    'owed_minor', coalesce((
      select -sum(le.amount_minor) from public.ledger_entries le
      join public.ledger_accounts la on la.id = le.account_id
      where la.type = 'SELLER_PAYABLE' and la.seller_id = sid), 0),
    'ready_minor', coalesce((select sum(amount_minor) from ready), 0),
    'in_payout_minor', coalesce((select sum(amount_minor) from public.payouts
      where seller_id = sid and status in ('DRAFT', 'APPROVED')), 0),
    'paid_minor', coalesce((select sum(amount_minor) from public.payouts where seller_id = sid and status = 'PAID'), 0),
    'payout_paused', coalesce((select payout_hold_until > now() from public.sellers where id = sid), false),
    'parcels', coalesce((select jsonb_agg(jsonb_build_object(
        'awb', r.awb, 'state', r.state, 'cod_minor', r.cod_amount_minor, 'net_minor', r.net,
        'delivered_at', r.delivered_at,
        'stage', case
          when r.payout_status = 'PAID' then 'paid'
          when r.payout_status in ('DRAFT', 'APPROVED') then 'in_payout'
          when r.id in (select parcel_id from ready) then 'ready'
          when private.parcel_has_open_dispute(r.id) then 'disputed'
          else 'waiting_cash' end)
        order by coalesce(r.delivered_at, r.updated_at) desc) from recent r), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', po.id, 'amount_minor', po.amount_minor, 'status', po.status, 'created_at', po.created_at,
        'due_by', po.due_by, 'paid_at', po.paid_at, 'bank_transaction_id', po.bank_transaction_id,
        'parcels', (select count(*) from public.payout_items i where i.payout_id = po.id))
        order by po.created_at desc)
      from (select * from public.payouts where seller_id = sid order by created_at desc limit 20) po), '[]'::jsonb)
  ) into out;
  return out;
end $$;

revoke all on function public.my_cod_summary(uuid) from public, anon;
grant execute on function public.my_cod_summary(uuid) to authenticated;
comment on function public.my_cod_summary(uuid) is
  'T-109: seller COD money view (owed, ready, in payout, paid; last 50 parcels; last 20 payouts). Read-only.';
