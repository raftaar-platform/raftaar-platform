-- T-058: data for printing shipping labels. Read-only.
-- A seller's own people see their own parcels; hub and admin staff see any parcel.
-- Unknown or foreign AWBs are simply left out (no hint that they exist).

create or replace function public.parcel_labels(p_awbs text[])
returns table (
  awb text,
  service public.service_type,
  booked_at timestamptz,
  seller_name text,
  seller_phone text,
  origin_city text,
  receiver_name text,
  receiver_phone text,
  receiver_address text,
  destination_city text,
  weight_grams integer,
  cod_amount_minor bigint,
  currency character
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  staff boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 then
    return;
  end if;
  if cardinality(p_awbs) > 200 then
    raise exception 'TOO_MANY_LABELS' using errcode = 'check_violation';
  end if;
  staff := private.has_any_role(array['super_admin', 'admin', 'hub_manager', 'hub_staff', 'counter_agent']::public.app_role[]);

  return query
  select p.awb, p.service, p.created_at, s.business_name, s.phone, oc.name,
         p.receiver_name, p.receiver_phone, p.receiver_address, dc.name,
         p.weight_grams, p.cod_amount_minor, p.currency
  from unnest(p_awbs) with ordinality as w(awb, ord)
  join public.parcels p on p.awb = w.awb
  join public.sellers s on s.id = p.seller_id
  left join public.cities oc on oc.id = s.pickup_city_id
  left join public.cities dc on dc.id = p.receiver_city_id
  where staff or p.seller_id in (select private.my_seller_ids())
  order by w.ord;
end $$;

revoke all on function public.parcel_labels(text[]) from public, anon;
grant execute on function public.parcel_labels(text[]) to authenticated;

comment on function public.parcel_labels(text[]) is
  'T-058: label data for up to 200 AWBs the caller may see (own seller, or hub/admin staff). Read-only.';
