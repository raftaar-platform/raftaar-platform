-- T-032 (founder decision 30 Nov 2026): the COD fee and tax are deducted from the seller.
--
-- Until now the delivery journal moved only the delivery fee from the seller's payable to
-- revenue. The booked price (parcels.price_breakdown, frozen at confirmation) also holds
-- the COD fee, insurance and tax; they are now posted too:
--   COD:          Dr RIDER_CASH cod               Cr SELLER_PAYABLE cod        (unchanged)
--   Fee:          Dr SELLER_PAYABLE fee           Cr DELIVERY_REVENUE fee      (unchanged)
--   COD fee+ins.: Dr SELLER_PAYABLE cod_fee+ins   Cr DELIVERY_REVENUE same     (new)
--   Tax:          Dr SELLER_PAYABLE tax           Cr TAX_PAYABLE tax           (new)
-- Parcels with no stored breakdown (booked before pricing existed) post as before.

alter type public.ledger_account_type add value if not exists 'TAX_PAYABLE';

create or replace function private.parcels_post_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rider_cash uuid;
  payable uuid;
  revenue uuid;
  tax_acc uuid;
  entries jsonb := '[]'::jsonb;
  extra bigint := coalesce((new.price_breakdown ->> 'cod_fee_minor')::bigint, 0)
                + coalesce((new.price_breakdown ->> 'insurance_minor')::bigint, 0);
  tax bigint := coalesce((new.price_breakdown ->> 'tax_minor')::bigint, 0);
begin
  payable := private.ledger_account('SELLER_PAYABLE', new.currency, p_seller => new.seller_id);
  revenue := private.ledger_account('DELIVERY_REVENUE', new.currency);

  if new.cod_amount_minor > 0 then
    if new.assigned_rider_id is null then
      raise exception 'COD parcel % delivered without an assigned rider', new.awb
        using errcode = 'check_violation';
    end if;
    rider_cash := private.ledger_account('RIDER_CASH', new.currency, p_rider => new.assigned_rider_id);
    entries := entries
      || jsonb_build_object('account', rider_cash, 'amount', new.cod_amount_minor)
      || jsonb_build_object('account', payable, 'amount', -new.cod_amount_minor);
  end if;

  entries := entries
    || jsonb_build_object('account', payable, 'amount', new.delivery_fee_minor)
    || jsonb_build_object('account', revenue, 'amount', -new.delivery_fee_minor);

  if extra > 0 then
    entries := entries
      || jsonb_build_object('account', payable, 'amount', extra)
      || jsonb_build_object('account', revenue, 'amount', -extra);
  end if;

  if tax > 0 then
    tax_acc := private.ledger_account('TAX_PAYABLE', new.currency);
    entries := entries
      || jsonb_build_object('account', payable, 'amount', tax)
      || jsonb_build_object('account', tax_acc, 'amount', -tax);
  end if;

  perform private.post_journal('parcel_delivered', new.currency, entries, new.id, new.awb,
    null, 'delivered:' || new.id::text);
  return null;
end $$;
