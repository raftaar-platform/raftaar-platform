-- Tax deduction certificate for sellers (follow-up to T-175/T-176, ADR 0033). A seller sees, for
-- a period, every amount withheld from their COD (income tax under section 6A, sales tax at 2%),
-- the totals by tax, and the FBR deposit receipts (CPR) that cover the period. Read-only.
create function public.my_tax_certificate(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.sellers;
begin
  s := private.owned_seller();
  if s.id is null then raise exception 'NOT_SELLER' using errcode = 'insufficient_privilege'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    return jsonb_build_object('result', 'period');
  end if;
  return jsonb_build_object(
    'result', 'ok',
    'seller', jsonb_build_object('business_name', s.business_name, 'seller_ref', s.application_ref,
      'ntn', s.ntn, 'strn', s.strn, 'atl_status', s.atl_status),
    'from', p_from, 'to', p_to,
    'totals', coalesce((select jsonb_object_agg(kind, jsonb_build_object('base_minor', b, 'amount_minor', a, 'parcels', n))
      from (select w.kind, sum(w.base_minor) b, sum(w.amount_minor) a, count(distinct w.parcel_id) n
            from public.cod_withholdings w
            where w.seller_id = s.id and (w.created_at at time zone 'Asia/Karachi')::date between p_from and p_to
            group by w.kind) t), '{}'::jsonb),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('awb', p.awb,
        'date', (w.created_at at time zone 'Asia/Karachi')::date, 'kind', w.kind, 'base_minor', w.base_minor,
        'rate_bps', w.rate_bps, 'atl_status', w.atl_status, 'amount_minor', w.amount_minor)
        order by w.created_at, w.kind)
      from public.cod_withholdings w join public.parcels p on p.id = w.parcel_id
      where w.seller_id = s.id and (w.created_at at time zone 'Asia/Karachi')::date between p_from and p_to), '[]'::jsonb),
    'deposits', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'cpr', d.cpr_number,
        'deposited_on', d.deposited_on, 'period_from', d.period_from, 'period_to', d.period_to)
        order by d.deposited_on)
      from public.wht_deposits d
      where d.status = 'POSTED' and d.period_from <= p_to and d.period_to >= p_from), '[]'::jsonb));
end $$;
revoke all on function public.my_tax_certificate(date, date) from public, anon;
grant execute on function public.my_tax_certificate(date, date) to authenticated;
