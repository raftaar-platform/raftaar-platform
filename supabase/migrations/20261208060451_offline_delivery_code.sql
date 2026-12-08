-- T-064 (ADR 0020, founder decision 8 Dec 2026): delivery without signal.
-- 1. When the hub hands a parcel to a rider, the buyer is emailed the delivery code (valid until
--    noon the next day, Pakistan time). The code is stored only as a keyed hash, as before.
-- 2. With no signal at the door, the rider app saves the code the buyer says, the photo and GPS on
--    the phone. When signal returns the outbox uploads the photo and sends a 'deliver' event.
-- 3. The SERVER checks the code (nothing that could reveal the code is ever on the phone), using
--    the time of delivery. Right -> DELIVERED, as if online. Wrong -> the parcel stays out for
--    delivery, the attempt counts toward the 5-try lock, and the hub board lists it under
--    "needs a call": the hub calls the buyer (record_hub_call) and the rider finishes with HUB_CALL.
-- The online rider_deliver is unchanged. Parcel states and transitions are unchanged.

insert into public.email_templates (template, locale, subject, body) values
('delivery_code', 'en', 'Your delivery code for parcel {{awb}}: {{code}}',
 E'Assalam-o-Alaikum,\n\nYour Raftaar Express parcel {{awb}} is out for delivery. Your delivery code is {{code}}.\n\nTell the rider this code only when the parcel is in your hands. It works until 12 noon tomorrow. Raftaar Express will never ask for this code by phone.\n\nRaftaar Express'),
('delivery_code', 'ur', 'پارسل {{awb}} کا ڈیلیوری کوڈ: {{code}}',
 E'السلام علیکم،\n\nرفتار ایکسپریس کا آپ کا پارسل {{awb}} ڈیلیوری کے لیے نکل گیا ہے۔ آپ کا ڈیلیوری کوڈ {{code}} ہے۔\n\nیہ کوڈ رائیڈر کو صرف تب بتائیں جب پارسل آپ کے ہاتھ میں ہو۔ یہ کل دوپہر 12 بجے تک کارآمد ہے۔ رفتار ایکسپریس فون پر کبھی یہ کوڈ نہیں مانگے گا۔\n\nرفتار ایکسپریس')
on conflict (template, locale) do nothing;

-- Issue the code once per run (a still-valid code from the last 12 hours is kept).
create function private.issue_delivery_code(p_parcel uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
  code text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
begin
  select * into p from public.parcels where id = p_parcel;
  if p.receiver_email is null then
    return;
  end if;
  if exists (select 1 from public.delivery_otps where parcel_id = p.id and used_at is null and expires_at > now()
             and created_at > now() - interval '12 hours') then
    return;
  end if;
  insert into public.delivery_otps (parcel_id, code_hash, created_by, expires_at)
  values (p.id, private.otp_hash(p.id, code), coalesce((select auth.uid()), p.assigned_rider_id),
          ((private.pk_now()::date + 1)::timestamp + interval '12 hours') at time zone 'Asia/Karachi');
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', p.receiver_email, 'delivery_code', 'ur', jsonb_build_object('awb', p.awb, 'code', code),
          'delivery_code:' || p.id::text || ':' || extract(epoch from clock_timestamp())::text);
end $$;

-- An offline delivery with the buyer's code, checked at the time it happened.
create function private.deliver_offline(p_awb text, p_photo_path text, p_lat numeric, p_lng numeric,
  p_accuracy_m numeric, p_otp text, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
  o public.delivery_otps;
begin
  select * into p from public.parcels
  where awb = upper(btrim(p_awb)) and state = 'DELIVERED' and assigned_rider_id = (select auth.uid());
  if found then
    return jsonb_build_object('ok', true, 'awb', p.awb, 'repeat', true);
  end if;
  p := private.rider_parcel(p_awb);
  if p_at is null or p_at > now() + interval '5 minutes' or p_at < now() - interval '48 hours' then
    raise exception 'BAD_TIME' using errcode = 'check_violation';
  end if;
  if split_part(coalesce(p_photo_path, ''), '/', 1) <> p.id::text
     or not exists (select 1 from storage.objects where bucket_id = 'pod-photos' and name = p_photo_path) then
    raise exception 'PHOTO_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180
     or p_accuracy_m is null or p_accuracy_m <= 0 or p_accuracy_m > 100 then
    raise exception 'GPS_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into o from public.delivery_otps
  where parcel_id = p.id and used_at is null and created_at <= p_at + interval '5 minutes' and expires_at > p_at
  order by created_at desc limit 1 for update;
  if not found then
    raise exception 'OTP_EXPIRED' using errcode = 'check_violation';
  end if;
  if o.attempts >= 5 then
    raise exception 'OTP_LOCKED' using errcode = 'check_violation';
  end if;
  if p_otp is null or private.otp_hash(p.id, btrim(p_otp)) <> o.code_hash then
    update public.delivery_otps set attempts = attempts + 1 where id = o.id;
    insert into public.parcel_events (parcel_id, event_type, actor_id, lat, lng, accuracy_m, occurred_at, payload)
    values (p.id, 'offline_code_wrong', (select auth.uid()), p_lat, p_lng, p_accuracy_m, p_at,
            jsonb_build_object('photo', p_photo_path));
    return jsonb_build_object('ok', false, 'error', 'OTP_WRONG', 'awb', p.awb);
  end if;
  update public.delivery_otps set used_at = now() where id = o.id;
  update public.parcels set pod_method = 'EMAIL_OTP', pod_photo_path = p_photo_path, pod_lat = p_lat,
    pod_lng = p_lng, pod_accuracy_m = p_accuracy_m, delivered_at = least(p_at, now()), state = 'DELIVERED'
  where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, actor_id, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'delivered', (select auth.uid()), p_lat, p_lng, p_accuracy_m, least(p_at, now()),
          jsonb_build_object('method', 'EMAIL_OTP', 'offline', true));
  return jsonb_build_object('ok', true, 'awb', p.awb, 'cod_minor', p.cod_amount_minor);
end $$;

revoke all on function private.issue_delivery_code(uuid),
  private.deliver_offline(text, text, numeric, numeric, numeric, text, timestamptz) from public, anon, authenticated;

create or replace function public.dispatch_for_delivery(p_node uuid, p_rider uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
  lim jsonb;
  exposure bigint;
  parcels_out int;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.riders where profile_id = p_rider and active and home_node_id = p_node) then
    raise exception 'RIDER_NOT_ACTIVE_HERE' using errcode = 'check_violation';
  end if;
  -- ADR 0018: no new run while the rider still holds COD from an earlier day or is over the cash limit.
  if private.rider_old_cash_minor(p_rider) > 0 then
    raise exception 'RIDER_COD_NOT_SETTLED' using errcode = 'check_violation',
      hint = 'old_cash_minor=' || private.rider_old_cash_minor(p_rider)::text;
  end if;
  if coalesce(private.rider_cash_status(p_rider), 'OK') = 'LOCKED' then
    raise exception 'RIDER_CASH_LIMIT' using errcode = 'check_violation';
  end if;
  -- ADR 0019: freelance riders carry COD only up to their level or deposit, and new riders 10 parcels.
  lim := private.rider_limits(p_rider);
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 100 then
    raise exception 'ONE_TO_100_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if p.current_node_id is distinct from p_node or p.destination_node_id is distinct from p_node then
        raise exception 'NOT_AT_THIS_HUB';
      end if;
      if p.state not in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED') then
        raise exception 'NOT_READY:%', p.state;
      end if;
      if p.retry_on is not null and p.retry_on > private.pk_now()::date then
        raise exception 'NOT_BEFORE:%', p.retry_on;
      end if;
      if lim is not null then
        select coalesce(sum(x.cod_amount_minor), 0), count(*) into exposure, parcels_out
        from public.parcels x where x.assigned_rider_id = p_rider and x.state = 'OUT_FOR_DELIVERY';
        exposure := exposure + private.rider_cash_minor(p_rider);
        if (lim ->> 'parcel_cap') is not null and parcels_out + 1 > (lim ->> 'parcel_cap')::int then
          raise exception 'RIDER_PARCEL_CAP';
        end if;
        if exposure + coalesce(p.cod_amount_minor, 0) > (lim ->> 'cash_limit_minor')::bigint then
          raise exception 'RIDER_COD_OVER_LIMIT';
        end if;
      end if;
      update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = p_rider, retry_on = null where id = p.id;
      insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
      values (p.id, 'dispatched', p_node, (select auth.uid()), now(), jsonb_build_object('rider', p_rider));
      -- ADR 0020: the buyer gets the delivery code now, so it can be checked even without signal.
      perform private.issue_delivery_code(p.id);
      out := out || jsonb_build_object('awb', a, 'ok', true, 'attempt', p.attempts + 1);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false,
        'error', case when sqlerrm like 'Maximum 3 delivery attempts%' then 'MAX_ATTEMPTS' else split_part(sqlerrm, ':', 1) end);
    end;
  end loop;
  return out;
end $$;

create or replace function public.hub_board(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'node', (select jsonb_build_object('id', n.id, 'code', n.code, 'city', c.name)
             from public.nodes n join public.cities c on c.id = n.city_id where n.id = p_node),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('awb', p.awb, 'state', p.state, 'attempts', p.attempts,
        'area', left(p.receiver_address, 60), 'cod_minor', p.cod_amount_minor, 'retry_on', p.retry_on)
        order by p.retry_on nulls first, p.updated_at)
      from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id = p_node
        and p.state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED')), '[]'::jsonb),
    'outbound', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id is distinct from p_node and p.state = 'IN_HUB'),
    'out_for_delivery', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.state = 'OUT_FOR_DELIVERY'),
    -- ADR 0020: a code typed offline was wrong; call the buyer (record_hub_call) so the rider can finish.
    'needs_call', coalesce((select jsonb_agg(jsonb_build_object('awb', p.awb, 'rider', pr.full_name) order by p.awb)
      from public.parcels p left join public.profiles pr on pr.id = p.assigned_rider_id
      where p.destination_node_id = p_node and p.state = 'OUT_FOR_DELIVERY'
        and exists (select 1 from public.parcel_events e where e.parcel_id = p.id and e.event_type = 'offline_code_wrong'
                    and not exists (select 1 from public.hub_calls c where c.parcel_id = p.id and c.confirmed
                                    and c.created_at > e.occurred_at))), '[]'::jsonb),
    'riders', coalesce((select jsonb_agg(jsonb_build_object('id', r.profile_id, 'name', pr.full_name,
        'out_now', (select count(*) from public.parcels x where x.assigned_rider_id = r.profile_id and x.state = 'OUT_FOR_DELIVERY'))
        order by pr.full_name)
      from public.riders r join public.profiles pr on pr.id = r.profile_id
      where r.home_node_id = p_node and r.active), '[]'::jsonb)
  );
end $$;

create or replace function public.apply_my_sync_events(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  e public.sync_inbox;
  out jsonb := '[]'::jsonb;
  st public.sync_status;
  res jsonb;
  code text;
begin
  if me is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  for e in
    select * from public.sync_inbox
    where actor_id = me and status = 'RECEIVED'
    order by client_created_at, id
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
    for update skip locked
  loop
    begin
      if e.event_type = 'attempt_failed' then
        perform public.rider_attempt_failed(
          e.payload ->> 'awb', e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric, nullif(e.payload ->> 'retry_on', '')::date);
        st := 'APPLIED';
        res := jsonb_build_object('ok', true);
      elsif e.event_type = 'deliver' then
        res := private.deliver_offline(
          e.payload ->> 'awb', e.payload ->> 'photo_path',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric, e.payload ->> 'otp',
          coalesce(nullif(e.payload ->> 'delivered_at', '')::timestamptz, e.client_created_at));
        st := case when (res ->> 'ok')::boolean then 'APPLIED' else 'CONFLICT' end;
      elsif e.event_type = 'pickup_scan' then
        res := public.rider_pickup_scan(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'awb',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      elsif e.event_type = 'pickup_failed' then
        res := public.rider_pickup_failed(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      else
        st := 'REJECTED';
        res := jsonb_build_object('ok', false, 'error', 'UNKNOWN_EVENT');
      end if;
    exception when others then
      code := split_part(sqlerrm, ':', 1);
      -- The parcel moved on while the phone was offline (delivered, reassigned, already failed).
      st := case when code in ('NOT_YOUR_PARCEL', 'NOT_OUT_FOR_DELIVERY', 'NOT_FOUND', 'PICKUP_CLOSED',
                                 'ALREADY_SCANNED_COMPLETE_INSTEAD', 'NOT_PICKABLE') then 'CONFLICT' else 'REJECTED' end;
      res := jsonb_build_object('ok', false, 'error', left(code, 60));
    end;
    update public.sync_inbox set status = st, result = res, processed_at = now() where id = e.id;
    out := out || jsonb_build_object('client_event_id', e.client_event_id, 'status', st, 'result', res);
  end loop;
  return out;
end $$;
