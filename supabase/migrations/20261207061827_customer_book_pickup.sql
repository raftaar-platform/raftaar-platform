-- T-122 slice 1 (ADR 0014): an ordinary customer books a home pickup without a seller account.
-- Signed in only with the 6-digit email code. Walk-in tier price, no COD, the fee is paid to
-- the rider at pickup. Slice 2 adds recording that payment and blocks hub receive until paid;
-- the website form ships only after slice 2.

insert into public.email_templates (template, locale, subject, body) values
('customer_pickup_booked', 'en', 'Pickup booked: {{awb}}',
 E'Assalam-o-Alaikum {{name}},\n\nYour home pickup is booked.\n\nTracking number: {{awb}}\nPickup: {{date}}, {{slot}}\nAddress: {{address}}\nDelivery fee: {{fee}}, paid to the rider at pickup (cash, JazzCash or Easypaisa).\n\nTrack your parcel:\n{{link}}\n\nNeed to change something? Call 0317 6468573.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('customer_pickup_booked', 'ur', 'Raftaar Express: پک اپ بک ہو گیا ({{awb}})',
 E'السلام علیکم {{name}}،\n\nآپ کا گھر سے پک اپ بک ہو گیا ہے۔\n\nٹریکنگ نمبر: {{awb}}\nپک اپ: {{date}}، {{slot}}\nپتا: {{address}}\nڈیلیوری فیس: {{fee}}، پک اپ پر رائیڈر کو ادا کریں (کیش، جاز کیش یا ایزی پیسہ)۔\n\nاپنا پارسل ٹریک کریں:\n{{link}}\n\nکچھ بدلنا ہو تو 0317 6468573 پر کال کریں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

create function public.customer_book_pickup(
  p_sender_name text, p_sender_phone text, p_pickup_address text, p_pickup_city uuid,
  p_receiver_name text, p_receiver_phone text, p_receiver_address text, p_receiver_city uuid,
  p_weight_g int, p_date date, p_slot public.pickup_slot, p_booking_key text,
  p_receiver_email text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  prof public.profiles;
  walk public.sellers;
  existing public.parcels;
  origin uuid;
  svc public.service_type;
  q jsonb;
  total bigint;
  new_awb text;
  pid uuid;
  pick uuid;
  pref text;
  today date := private.pk_now()::date;
  st public.email_settings;
  addr text := btrim(coalesce(p_pickup_address, ''));
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into prof from public.profiles where id = me;
  select * into walk from public.sellers s where s.is_walk_in
    and s.country_code = (select country_code from public.cities where id = p_pickup_city);
  if not found then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  if p_booking_key is null or p_booking_key !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
  end if;
  -- Double tap or retry after a lost answer: give the first booking back (same person only).
  select * into existing from public.parcels where seller_id = walk.id and booking_key = p_booking_key;
  if found then
    if existing.created_by <> me then
      raise exception 'BOOKING_KEY_REQUIRED' using errcode = 'check_violation';
    end if;
    select sp.ref into pref from public.seller_pickup_parcels x join public.seller_pickups sp on sp.id = x.pickup_id
    where x.parcel_id = existing.id;
    return jsonb_build_object('awb', existing.awb, 'ref', pref, 'repeat', true,
      'total_minor', (existing.price_quote ->> 'total_minor')::bigint);
  end if;
  if char_length(btrim(coalesce(p_sender_name, ''))) not between 2 and 120
     or coalesce(p_sender_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'SENDER_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(addr) not between 10 and 500 then
    raise exception 'PICKUP_ADDRESS_REQUIRED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_receiver_name, ''))) not between 2 and 120
     or coalesce(p_receiver_phone, '') !~ '^\+[1-9][0-9]{7,14}$'
     or char_length(btrim(coalesce(p_receiver_address, ''))) not between 10 and 500 then
    raise exception 'RECEIVER_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_weight_g is null or p_weight_g < 1 or p_weight_g > 30000 then
    raise exception 'WEIGHT_OUT_OF_RANGE' using errcode = 'check_violation';
  end if;
  if p_date is null or p_date < today or p_date > today + 7 then
    raise exception 'BAD_DATE' using errcode = 'check_violation';
  end if;
  if p_date = today and private.pk_now()::time >= time '12:00' then
    raise exception 'SAME_DAY_CUTOFF' using errcode = 'check_violation';
  end if;
  if p_slot is null then
    raise exception 'BAD_SLOT' using errcode = 'check_violation';
  end if;
  origin := private.delivery_node_for_city(p_pickup_city);
  if origin is null then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  if (select country_code from public.cities where id = p_receiver_city) is distinct from walk.country_code then
    raise exception 'UNKNOWN_CITY' using errcode = 'check_violation';
  end if;
  -- Anti-abuse: at most 3 open home-pickup bookings per person.
  if (select count(*) from public.parcels where seller_id = walk.id and booked_via = 'customer_web'
      and created_by = me and state in ('BOOKED', 'CONFIRMED')) >= 3 then
    raise exception 'TOO_MANY_OPEN_BOOKINGS' using errcode = 'check_violation';
  end if;

  svc := case when p_receiver_city = p_pickup_city then 'intra_city' else 'inter_city' end;
  q := private.quote(walk.country_code, svc, p_pickup_city, p_receiver_city, p_weight_g, 0, 0, null, 'walk_in');
  total := (q ->> 'total_minor')::bigint;

  new_awb := private.next_awb(walk.country_code);
  insert into public.parcels (
    awb, country_code, seller_id, booked_via, service, origin_node_id,
    receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id,
    weight_grams, currency, declared_value_minor, cod_amount_minor, delivery_fee_minor,
    created_by, booking_key, price_quote, sender_name, sender_phone, prepaid_at_counter)
  values (
    new_awb, walk.country_code, walk.id, 'customer_web', svc, origin,
    btrim(p_receiver_name), p_receiver_phone, nullif(lower(btrim(coalesce(p_receiver_email, ''))), ''),
    btrim(p_receiver_address), p_receiver_city,
    p_weight_g, q ->> 'currency', 0, 0, (q ->> 'delivery_fee_minor')::bigint,
    me, p_booking_key, q, btrim(p_sender_name), p_sender_phone, false)
  returning id into pid;

  insert into public.seller_pickups (seller_id, pickup_date, slot, address, phone, note, parcel_count, created_by)
  values (walk.id, p_date, p_slot, addr, p_sender_phone,
    left('Home pickup for ' || btrim(p_sender_name) || '. Collect fee Rs ' || (total / 100)::text
         || coalesce('. ' || nullif(btrim(p_note), ''), ''), 300), 1, me)
  returning id, ref into pick, pref;
  insert into public.seller_pickup_parcels (pickup_id, parcel_id) values (pick, pid);

  select * into st from public.email_settings where id;
  if prof.email is not null then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    values ('EMAIL', me, prof.email, 'customer_pickup_booked', coalesce(prof.preferred_locale, 'ur'),
      jsonb_build_object('name', btrim(p_sender_name), 'awb', new_awb, 'date', to_char(p_date, 'DD Mon YYYY'),
        'slot', p_slot::text, 'address', addr, 'fee', 'Rs ' || to_char(total / 100.0, 'FM999,999,990'),
        'link', coalesce(st.app_url, 'https://raftaarexpress.pk') || '/track?awb=' || new_awb),
      'customer_pickup_booked:' || pid::text);
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'customer_pickup_booked', 'parcel', pid::text,
    jsonb_build_object('awb', new_awb, 'pickup', pref, 'total_minor', total, 'date', p_date, 'slot', p_slot));
  return jsonb_build_object('awb', new_awb, 'ref', pref, 'repeat', false, 'total_minor', total, 'quote', q);
end $$;

-- The customer's own home-pickup bookings (newest first).
create function public.my_customer_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'awb', p.awb, 'state', p.state, 'created_at', p.created_at, 'receiver_name', p.receiver_name,
    'receiver_city', c.name, 'total_minor', (p.price_quote ->> 'total_minor')::bigint, 'paid', p.prepaid_at_counter,
    'pickup_ref', sp.ref, 'pickup_date', sp.pickup_date, 'slot', sp.slot) order by p.created_at desc), '[]'::jsonb)
  from public.parcels p
  join public.cities c on c.id = p.receiver_city_id
  left join public.seller_pickup_parcels x on x.parcel_id = p.id
  left join public.seller_pickups sp on sp.id = x.pickup_id
  where p.booked_via = 'customer_web' and p.created_by = (select auth.uid())
    and p.created_at > now() - interval '180 days'
$$;

revoke all on function public.customer_book_pickup(text, text, text, uuid, text, text, text, uuid, int, date, public.pickup_slot, text, text, text) from public, anon;
revoke all on function public.my_customer_bookings() from public, anon;
grant execute on function public.customer_book_pickup(text, text, text, uuid, text, text, text, uuid, int, date, public.pickup_slot, text, text, text) to authenticated;
grant execute on function public.my_customer_bookings() to authenticated;
