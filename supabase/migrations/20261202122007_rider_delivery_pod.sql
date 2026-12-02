-- T-112 (FL-07): rider delivery with proof of delivery (BR-01 as revised 29 Nov 2026), and
-- failed attempts. Implements the existing rules; it does not change them:
--   photo + GPS (accuracy <= 100 m) always; identity by the OTP emailed to the buyer, or by a
--   recorded hub phone call plus the receiver's name. The delivered_needs_proof check and the
--   state guard stay the final word. COD posting at delivery is the existing money trigger.

-- 1. Delivery photos: private bucket, one folder per parcel. Only the assigned rider of a parcel
--    that is out for delivery can upload; nobody can overwrite or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pod-photos', 'pod-photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy pod_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pod-photos' and exists (
    select 1 from public.parcels p
    where p.id::text = (storage.foldername(name))[1]
      and p.assigned_rider_id = (select auth.uid()) and p.state = 'OUT_FOR_DELIVERY')
);
create policy pod_photos_read on storage.objects for select to authenticated using (
  bucket_id = 'pod-photos' and exists (
    select 1 from public.parcels p
    where p.id::text = (storage.foldername(name))[1]
      and (p.assigned_rider_id = (select auth.uid()) or (select private.can_act_on_parcel(p.id))))
);

-- 2. Buyer OTP: 6 digits, stored only as a keyed hash, valid 10 minutes, 5 tries, 3 per hour.
create table public.delivery_otps (
  id          uuid primary key default gen_random_uuid(),
  parcel_id   uuid not null references public.parcels (id) on delete restrict,
  code_hash   text not null,
  attempts    smallint not null default 0,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index delivery_otps_parcel_idx on public.delivery_otps (parcel_id, created_at desc);
alter table public.delivery_otps enable row level security; -- no policies: functions only

-- 3. Hub call record (the fallback when the buyer has no email or the OTP does not arrive).
create table public.hub_calls (
  id             uuid primary key default gen_random_uuid(),
  parcel_id      uuid not null references public.parcels (id) on delete restrict,
  node_id        uuid not null references public.nodes (id),
  called_by      uuid not null references public.profiles (id),
  receiver_name  text not null check (char_length(btrim(receiver_name)) between 2 and 120),
  confirmed      boolean not null,
  note           text check (note is null or char_length(note) <= 500),
  created_at     timestamptz not null default now()
);
create index hub_calls_parcel_idx on public.hub_calls (parcel_id, created_at desc);
alter table public.hub_calls enable row level security;
grant select on public.hub_calls to authenticated;
create policy hub_calls_read on public.hub_calls for select to authenticated
  using ((select private.can_act_on_parcel(parcel_id)));

create function private.otp_hash(p_parcel uuid, p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select private.identity_hash('delivery_otp:' || p_parcel::text, p_code)
$$;
revoke all on function private.otp_hash(uuid, text) from public, anon, authenticated;

-- The rider's own parcel, locked, still out for delivery.
create function private.rider_parcel(p_awb text) returns public.parcels
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
begin
  select * into p from public.parcels where awb = upper(btrim(p_awb)) for update;
  if not found or p.assigned_rider_id is distinct from (select auth.uid()) then
    raise exception 'NOT_YOUR_PARCEL' using errcode = 'insufficient_privilege';
  end if;
  if p.state <> 'OUT_FOR_DELIVERY' then
    raise exception 'NOT_OUT_FOR_DELIVERY' using errcode = 'check_violation';
  end if;
  return p;
end $$;
revoke all on function private.rider_parcel(text) from public, anon, authenticated;

create function public.request_delivery_otp(p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.rider_parcel(p_awb);
  code text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
begin
  if p.receiver_email is null then
    raise exception 'NO_BUYER_EMAIL' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.delivery_otps where parcel_id = p.id and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'TOO_MANY_CODES' using errcode = 'check_violation';
  end if;
  update public.delivery_otps set expires_at = least(expires_at, now()) where parcel_id = p.id and used_at is null;
  insert into public.delivery_otps (parcel_id, code_hash, created_by, expires_at)
  values (p.id, private.otp_hash(p.id, code), (select auth.uid()), now() + interval '10 minutes');
  -- The code travels only in the email; it is not stored in clear anywhere else.
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', p.receiver_email, 'delivery_otp', 'ur',
          jsonb_build_object('awb', p.awb, 'code', code, 'minutes', 10),
          'delivery_otp:' || p.id::text || ':' || extract(epoch from clock_timestamp())::text);
  return jsonb_build_object('sent_to', regexp_replace(p.receiver_email, '^(.).*(@.*)$', '\1***\2'), 'minutes', 10);
end $$;

-- Hub staff at the parcel's destination record the call they made to the buyer.
create function public.record_hub_call(p_awb text, p_receiver_name text, p_confirmed boolean, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
  cid uuid;
begin
  select * into p from public.parcels where awb = upper(btrim(p_awb));
  if not found or not private.can_work_node(p.destination_node_id) then
    raise exception 'NOT_STAFF_FOR_THIS_PARCEL' using errcode = 'insufficient_privilege';
  end if;
  if p.state <> 'OUT_FOR_DELIVERY' then
    raise exception 'NOT_OUT_FOR_DELIVERY' using errcode = 'check_violation';
  end if;
  insert into public.hub_calls (parcel_id, node_id, called_by, receiver_name, confirmed, note)
  values (p.id, p.destination_node_id, (select auth.uid()), btrim(p_receiver_name), coalesce(p_confirmed, false),
          nullif(btrim(coalesce(p_note, '')), ''))
  returning id into cid;
  insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
  values (p.id, 'hub_call', p.destination_node_id, (select auth.uid()), now(),
          jsonb_build_object('call', cid, 'confirmed', coalesce(p_confirmed, false)));
  return cid;
end $$;

create function public.rider_deliver(
  p_awb text, p_photo_path text, p_lat numeric, p_lng numeric, p_accuracy_m numeric,
  p_method public.pod_method, p_otp text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.rider_parcel(p_awb);
  o public.delivery_otps;
  c public.hub_calls;
begin
  if split_part(coalesce(p_photo_path, ''), '/', 1) <> p.id::text
     or not exists (select 1 from storage.objects where bucket_id = 'pod-photos' and name = p_photo_path) then
    raise exception 'PHOTO_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180
     or p_accuracy_m is null or p_accuracy_m <= 0 or p_accuracy_m > 100 then
    raise exception 'GPS_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_method = 'EMAIL_OTP' then
    select * into o from public.delivery_otps
    where parcel_id = p.id and used_at is null and expires_at > now()
    order by created_at desc limit 1 for update;
    if not found then
      raise exception 'OTP_EXPIRED' using errcode = 'check_violation';
    end if;
    if o.attempts >= 5 then
      raise exception 'OTP_LOCKED' using errcode = 'check_violation';
    end if;
    if p_otp is null or private.otp_hash(p.id, btrim(p_otp)) <> o.code_hash then
      update public.delivery_otps set attempts = attempts + 1 where id = o.id;
      return jsonb_build_object('ok', false, 'error', 'OTP_WRONG', 'tries_left', 4 - o.attempts);
    end if;
    update public.delivery_otps set used_at = now() where id = o.id;
    update public.parcels set pod_method = 'EMAIL_OTP', pod_photo_path = p_photo_path, pod_lat = p_lat,
      pod_lng = p_lng, pod_accuracy_m = p_accuracy_m, delivered_at = now(), state = 'DELIVERED'
    where id = p.id;
  elsif p_method = 'HUB_CALL' then
    select * into c from public.hub_calls
    where parcel_id = p.id and confirmed and created_at > now() - interval '3 hours'
    order by created_at desc limit 1;
    if not found then
      raise exception 'HUB_CALL_REQUIRED' using errcode = 'check_violation';
    end if;
    update public.parcels set pod_method = 'HUB_CALL', pod_call_log_id = c.id::text, pod_receiver_name = c.receiver_name,
      pod_photo_path = p_photo_path, pod_lat = p_lat, pod_lng = p_lng, pod_accuracy_m = p_accuracy_m,
      delivered_at = now(), state = 'DELIVERED'
    where id = p.id;
  else
    raise exception 'BAD_METHOD' using errcode = 'check_violation';
  end if;
  insert into public.parcel_events (parcel_id, event_type, actor_id, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'delivered', (select auth.uid()), p_lat, p_lng, p_accuracy_m, now(),
          jsonb_build_object('method', p_method));
  return jsonb_build_object('ok', true, 'awb', p.awb, 'cod_minor', p.cod_amount_minor);
end $$;

-- Failed attempt with a reason (BR-04/05). The parcel goes back to the hub's ready list.
create function public.rider_attempt_failed(p_awb text, p_reason text, p_lat numeric default null,
  p_lng numeric default null, p_accuracy_m numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.rider_parcel(p_awb);
begin
  if p_reason not in ('buyer_unreachable', 'buyer_refused', 'address_not_found', 'buyer_rescheduled',
                      'cash_not_ready', 'other') then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'ATTEMPT_FAILED' where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, actor_id, reason_code, lat, lng, accuracy_m, occurred_at)
  values (p.id, 'attempt_failed', (select auth.uid()), p_reason, p_lat, p_lng, p_accuracy_m, now());
end $$;

-- The rider's run: parcels out for delivery with what is needed at the door.
create function public.rider_my_run() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'awb', p.awb, 'parcel', p.id, 'name', p.receiver_name, 'phone', p.receiver_phone,
      'address', p.receiver_address, 'city', c.name, 'cod_minor', p.cod_amount_minor,
      'attempt', p.attempts, 'has_email', p.receiver_email is not null,
      'hub_call_ok', exists (select 1 from public.hub_calls h where h.parcel_id = p.id and h.confirmed
                             and h.created_at > now() - interval '3 hours'))
    order by p.updated_at), '[]'::jsonb)
  from public.parcels p left join public.cities c on c.id = p.receiver_city_id
  where p.assigned_rider_id = (select auth.uid()) and p.state = 'OUT_FOR_DELIVERY'
$$;

revoke all on function public.request_delivery_otp(text), public.record_hub_call(text, text, boolean, text),
  public.rider_deliver(text, text, numeric, numeric, numeric, public.pod_method, text),
  public.rider_attempt_failed(text, text, numeric, numeric, numeric), public.rider_my_run() from public, anon;
grant execute on function public.request_delivery_otp(text), public.record_hub_call(text, text, boolean, text),
  public.rider_deliver(text, text, numeric, numeric, numeric, public.pod_method, text),
  public.rider_attempt_failed(text, text, numeric, numeric, numeric), public.rider_my_run() to authenticated;
