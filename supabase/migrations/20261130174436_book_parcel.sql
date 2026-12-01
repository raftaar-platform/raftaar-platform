-- T-054 single booking (FL-04): one RPC books one parcel for the caller's approved seller.
-- The database decides everything that matters: who may book, the service, the price, the
-- COD limit for the seller's risk tier (ADR 0009) and the AWB. A retry with the same
-- booking key returns the first booking instead of creating a second parcel.

alter table public.parcels
  add column booking_key text check (booking_key ~ '^[A-Za-z0-9-]{8,64}$'),
  add column price_quote jsonb;
create unique index parcels_seller_booking_key on public.parcels (seller_id, booking_key)
  where booking_key is not null;

create function public.book_parcel(
  p_receiver_name text,
  p_receiver_phone text,
  p_receiver_address text,
  p_receiver_city uuid,
  p_weight_g int,
  p_cod_minor bigint,
  p_declared_minor bigint,
  p_booking_key text,
  p_receiver_email text default null,
  p_seller uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sel public.sellers%rowtype;
  sid uuid := p_seller;
  n int;
  existing public.parcels%rowtype;
  svc public.service_type;
  dest_country char(2);
  q jsonb;
  lim bigint;
  new_awb text;
  pid uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;

  -- Which seller: the one given (must be the caller's) or the caller's only seller.
  if sid is null then
    select count(*), min(x::text)::uuid into n, sid from private.my_seller_ids() x;
    if n <> 1 then
      raise exception 'CHOOSE_SELLER' using errcode = 'check_violation';
    end if;
  elsif sid not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  if not private.seller_can_book(sid) then
    raise exception 'SELLER_NOT_APPROVED' using errcode = 'insufficient_privilege';
  end if;
  select * into sel from public.sellers where id = sid;

  -- Same booking key again (double tap, retry after a timeout): return the first booking.
  if p_booking_key is null or p_booking_key !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into existing from public.parcels where seller_id = sid and booking_key = p_booking_key;
  if found then
    return jsonb_build_object('parcel_id', existing.id, 'awb', existing.awb, 'repeat', true,
      'total_minor', (existing.price_quote ->> 'total_minor')::bigint,
      'cod_minor', existing.cod_amount_minor, 'service', existing.service);
  end if;

  if p_weight_g is null or p_weight_g < 1 or p_weight_g > 100000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if coalesce(p_cod_minor, 0) < 0 or coalesce(p_declared_minor, 0) < 0 then
    raise exception 'AMOUNT_NEGATIVE' using errcode = 'check_violation';
  end if;

  -- COD limit per parcel for the seller's risk tier (ADR 0009).
  select t.cod_limit_minor into lim from public.seller_risk_tiers t where t.tier = sel.risk_tier;
  if coalesce(p_cod_minor, 0) > coalesce(lim, 0) then
    raise exception 'COD_OVER_LIMIT:%', coalesce(lim, 0) using errcode = 'check_violation';
  end if;

  -- Service from the route: same city is intra-city, otherwise inter-city.
  select country_code into dest_country from public.cities where id = p_receiver_city;
  if dest_country is null then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if dest_country <> sel.country_code then
    raise exception 'INTERNATIONAL_NOT_SUPPORTED' using errcode = 'check_violation';
  end if;
  svc := case when p_receiver_city = sel.pickup_city_id then 'intra_city' else 'inter_city' end;

  -- Approved sellers always pay the account rate (ADR 0008).
  q := private.quote(sel.country_code, svc, sel.pickup_city_id, p_receiver_city, p_weight_g,
                     coalesce(p_cod_minor, 0), coalesce(p_declared_minor, 0), null, 'account');

  new_awb := private.next_awb(sel.country_code);
  insert into public.parcels (
    awb, country_code, seller_id, booked_via, service,
    receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
    weight_grams, currency, declared_value_minor, cod_amount_minor, delivery_fee_minor,
    created_by, booking_key, price_quote)
  values (
    new_awb, sel.country_code, sid, 'seller_portal', svc,
    trim(p_receiver_name), p_receiver_phone, nullif(lower(trim(p_receiver_email)), ''),
    trim(p_receiver_address), p_receiver_city,
    p_weight_g, q ->> 'currency', coalesce(p_declared_minor, 0), coalesce(p_cod_minor, 0),
    (q ->> 'delivery_fee_minor')::bigint,
    (select auth.uid()), p_booking_key, q)
  returning id into pid;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'parcel_booked', 'parcel', pid::text,
          jsonb_build_object('awb', new_awb, 'seller', sid, 'service', svc,
                             'cod_minor', coalesce(p_cod_minor, 0), 'total_minor', q -> 'total_minor'));

  return jsonb_build_object('parcel_id', pid, 'awb', new_awb, 'repeat', false,
    'total_minor', (q ->> 'total_minor')::bigint, 'cod_minor', coalesce(p_cod_minor, 0),
    'service', svc, 'quote', q);
end $$;

revoke all on function public.book_parcel(text, text, text, uuid, int, bigint, bigint, text, text, uuid)
  from public, anon;
grant execute on function public.book_parcel(text, text, text, uuid, int, bigint, bigint, text, text, uuid)
  to authenticated;

-- What the booking form needs before showing a price: the caller's seller, its city, its
-- COD limit and whether booking is open (seller approved and a rate card active).
create function public.my_booking_context() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.id is null then jsonb_build_object('seller', null) else jsonb_build_object(
    'seller', s.id,
    'pickup_city', s.pickup_city_id,
    'can_book', private.seller_can_book(s.id),
    'cod_limit_minor', (select t.cod_limit_minor from public.seller_risk_tiers t where t.tier = s.risk_tier),
    'rates_active', exists (select 1 from public.pricing_rule_sets r
                            where r.country_code = s.country_code and r.status = 'ACTIVE'))
  end
  from (select 1) one
  left join lateral (
    select x.* from public.sellers x where x.id in (select private.my_seller_ids())
    order by x.created_at limit 1) s on true;
$$;
revoke all on function public.my_booking_context() from public, anon;
grant execute on function public.my_booking_context() to authenticated;
