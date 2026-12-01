-- T-055 bulk booking (FL-05). The booking rules move into one internal function so a single
-- booking and every row of a bulk upload follow exactly the same checks (T-054).

alter type public.booking_channel add value if not exists 'bulk_upload';

create function private.book_parcel_for(
  sid uuid,
  p_receiver_name text,
  p_receiver_phone text,
  p_receiver_address text,
  p_receiver_city uuid,
  p_weight_g int,
  p_cod_minor bigint,
  p_declared_minor bigint,
  p_booking_key text,
  p_receiver_email text,
  p_channel public.booking_channel
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sel public.sellers%rowtype;
  existing public.parcels%rowtype;
  svc public.service_type;
  dest_country char(2);
  q jsonb;
  lim bigint;
  new_awb text;
  pid uuid;
begin
  select * into sel from public.sellers where id = sid;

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

  select t.cod_limit_minor into lim from public.seller_risk_tiers t where t.tier = sel.risk_tier;
  if coalesce(p_cod_minor, 0) > coalesce(lim, 0) then
    raise exception 'COD_OVER_LIMIT:%', coalesce(lim, 0) using errcode = 'check_violation';
  end if;

  select country_code into dest_country from public.cities where id = p_receiver_city;
  if dest_country is null then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  if dest_country <> sel.country_code then
    raise exception 'INTERNATIONAL_NOT_SUPPORTED' using errcode = 'check_violation';
  end if;
  svc := case when p_receiver_city = sel.pickup_city_id then 'intra_city' else 'inter_city' end;

  q := private.quote(sel.country_code, svc, sel.pickup_city_id, p_receiver_city, p_weight_g,
                     coalesce(p_cod_minor, 0), coalesce(p_declared_minor, 0), null, 'account');

  new_awb := private.next_awb(sel.country_code);
  insert into public.parcels (
    awb, country_code, seller_id, booked_via, service,
    receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
    weight_grams, currency, declared_value_minor, cod_amount_minor, delivery_fee_minor,
    created_by, booking_key, price_quote)
  values (
    new_awb, sel.country_code, sid, p_channel, svc,
    trim(p_receiver_name), p_receiver_phone, nullif(lower(trim(p_receiver_email)), ''),
    trim(p_receiver_address), p_receiver_city,
    p_weight_g, q ->> 'currency', coalesce(p_declared_minor, 0), coalesce(p_cod_minor, 0),
    (q ->> 'delivery_fee_minor')::bigint,
    (select auth.uid()), p_booking_key, q)
  returning id into pid;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'parcel_booked', 'parcel', pid::text,
          jsonb_build_object('awb', new_awb, 'seller', sid, 'service', svc, 'channel', p_channel,
                             'cod_minor', coalesce(p_cod_minor, 0), 'total_minor', q -> 'total_minor'));

  return jsonb_build_object('parcel_id', pid, 'awb', new_awb, 'repeat', false,
    'total_minor', (q ->> 'total_minor')::bigint, 'cod_minor', coalesce(p_cod_minor, 0),
    'service', svc, 'quote', q);
end $$;
revoke all on function private.book_parcel_for(uuid, text, text, text, uuid, int, bigint, bigint, text, text, public.booking_channel)
  from public, anon, authenticated;

-- Which seller the caller books for: the one given (must be theirs) or their only seller.
create function private.booking_seller(p_seller uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid := p_seller;
  n int;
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
  if not private.seller_can_book(sid) then
    raise exception 'SELLER_NOT_APPROVED' using errcode = 'insufficient_privilege';
  end if;
  return sid;
end $$;
revoke all on function private.booking_seller(uuid) from public, anon, authenticated;

-- Single booking keeps its signature and behaviour; it now uses the shared rules.
create or replace function public.book_parcel(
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
begin
  return private.book_parcel_for(private.booking_seller(p_seller), p_receiver_name,
    p_receiver_phone, p_receiver_address, p_receiver_city, p_weight_g, p_cod_minor,
    p_declared_minor, p_booking_key, p_receiver_email, 'seller_portal');
end $$;

-- Bulk booking: up to 200 rows. Each row is booked on its own: a bad row is reported with
-- its reason and does not stop the others. Row keys are `<batch key>-<row number>`, so
-- uploading the same file again returns the same parcels instead of booking twice.
create function public.book_parcels_bulk(p_batch_key text, p_rows jsonb, p_seller uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := private.booking_seller(p_seller);
  r jsonb;
  i int := 0;
  res jsonb;
  out jsonb := '[]'::jsonb;
  booked int := 0;
  failed int := 0;
begin
  if p_batch_key is null or p_batch_key !~ '^[A-Za-z0-9-]{8,48}$' then
    raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'NO_ROWS' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_rows) > 200 then
    raise exception 'TOO_MANY_ROWS' using errcode = 'check_violation';
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      res := private.book_parcel_for(sid,
        r ->> 'name', r ->> 'phone', r ->> 'address', (r ->> 'city')::uuid,
        (r ->> 'weight_g')::int, coalesce((r ->> 'cod_minor')::bigint, 0),
        coalesce((r ->> 'declared_minor')::bigint, 0),
        p_batch_key || '-' || i, r ->> 'email', 'bulk_upload');
      out := out || jsonb_build_array(jsonb_build_object('row', i, 'ok', true, 'awb', res ->> 'awb',
        'total_minor', (res ->> 'total_minor')::bigint, 'repeat', (res ->> 'repeat')::boolean));
      booked := booked + 1;
    exception when others then
      out := out || jsonb_build_array(jsonb_build_object('row', i, 'ok', false, 'error', sqlerrm));
      failed := failed + 1;
    end;
  end loop;

  return jsonb_build_object('booked', booked, 'failed', failed, 'rows', out);
end $$;
revoke all on function public.book_parcels_bulk(text, jsonb, uuid) from public, anon;
grant execute on function public.book_parcels_bulk(text, jsonb, uuid) to authenticated;
