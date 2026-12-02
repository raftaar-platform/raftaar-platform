-- T-056: buyer confirmation link (FL-06), email only (ADR 0002: no SMS/WhatsApp in Release 1).
--
-- When a parcel is booked with a buyer email, the buyer gets a private link. With it the buyer
-- can see the parcel, confirm it, drop a location pin and add a landmark for the rider, or
-- cancel the order before it is picked up. The link token is 32 random characters; only a keyed
-- hash is stored. The link stops working after delivery, return or cancellation, or 21 days.
-- Parcel state machine unchanged: confirming does not move the parcel; cancelling uses the
-- existing BOOKED/CONFIRMED/PICKUP_FAILED -> CANCELLED edges. No money effect (money posts only
-- on delivery).

alter table public.email_settings
  add column app_url text not null default 'https://raftaar-web.yousuf-003.workers.dev'
    check (app_url ~ '^https://[a-z0-9.-]+$'),
  add column buyer_links_enabled boolean not null default true;

create type public.buyer_cancel_reason as enum ('not_ordered', 'changed_mind', 'wrong_details', 'other');

create table public.buyer_links (
  parcel_id       uuid primary key references public.parcels (id) on delete restrict,
  token_hash      text not null unique,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '21 days',
  opened_at       timestamptz,
  confirmed_at    timestamptz,
  pin_lat         numeric(9, 6) check (pin_lat between -90 and 90),
  pin_lng         numeric(9, 6) check (pin_lng between -180 and 180),
  pin_accuracy_m  numeric(7, 1) check (pin_accuracy_m > 0 and pin_accuracy_m <= 200),
  landmark        text check (landmark is null or char_length(landmark) between 2 and 200),
  cancelled_at    timestamptz,
  cancel_reason   public.buyer_cancel_reason,
  changes         smallint not null default 0 check (changes between 0 and 20),
  constraint pin_complete check ((pin_lat is null) = (pin_lng is null) and (pin_lat is null) = (pin_accuracy_m is null))
);

alter table public.buyer_links enable row level security;
-- Read: the seller's people (to see whether the buyer confirmed), hub staff and admins.
-- The buyer never reads the table directly; the functions below serve the link.
create policy buyer_links_read on public.buyer_links for select to authenticated using (
  parcel_id in (select id from public.parcels)
);
revoke all on public.buyer_links from anon, authenticated;
grant select (parcel_id, created_at, expires_at, opened_at, confirmed_at, pin_lat, pin_lng,
  pin_accuracy_m, landmark, cancelled_at, cancel_reason) on public.buyer_links to authenticated;

insert into public.email_templates (template, locale, subject, body) values
('buyer_confirm', 'en', 'Please confirm your order from {{shop}} ({{awb}})',
 E'Assalam-o-Alaikum {{name}},\n\n{{shop}} has booked parcel {{awb}} for you with Raftaar Express. Amount to pay on delivery: {{cod}}.\n\nPlease open this link to confirm the order and set your exact location for the rider, or cancel it if you did not order it:\n{{link}}\n\nThe link is private to you. Do not share it.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('buyer_confirm', 'ur', '{{shop}} کا آرڈر ({{awb}}) کنفرم کریں',
 E'السلام علیکم {{name}}،\n\n{{shop}} نے رفتار ایکسپریس سے آپ کے لیے پارسل {{awb}} بک کیا ہے۔ ڈیلیوری پر ادا کرنے والی رقم: {{cod}}۔\n\nبراہ کرم یہ لنک کھولیں، آرڈر کنفرم کریں اور رائیڈر کے لیے اپنی درست جگہ لگائیں۔ اگر آپ نے یہ آرڈر نہیں دیا تو یہیں سے کینسل کر دیں:\n{{link}}\n\nیہ لنک صرف آپ کے لیے ہے، کسی کو نہ بھیجیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'),
('buyer_cancelled', 'en', 'Buyer cancelled parcel {{awb}}',
 E'Assalam-o-Alaikum,\n\nThe buyer cancelled parcel {{awb}} ({{receiver}}) using the confirmation link before pickup. Reason: {{reason}}.\n\nThe parcel will not be collected. No charge applies.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('buyer_cancelled', 'ur', 'خریدار نے پارسل {{awb}} کینسل کر دیا',
 E'السلام علیکم،\n\nخریدار ({{receiver}}) نے پک اپ سے پہلے کنفرمیشن لنک کے ذریعے پارسل {{awb}} کینسل کر دیا ہے۔ وجہ: {{reason}}۔\n\nیہ پارسل اٹھایا نہیں جائے گا اور اس پر کوئی چارج نہیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

-- New parcel with a buyer email: create the link and queue the email.
create function private.parcels_buyer_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st public.email_settings;
  tok text;
  shop text;
begin
  select * into st from public.email_settings where id;
  if new.receiver_email is null or not coalesce(st.buyer_links_enabled, false) then
    return null;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.buyer_links (parcel_id, token_hash)
  values (new.id, private.identity_hash('buyer_link', tok));
  select business_name into shop from public.sellers where id = new.seller_id;
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', new.receiver_email, 'buyer_confirm', 'ur',
    jsonb_build_object('awb', new.awb, 'shop', shop, 'name', new.receiver_name,
      'cod', case when new.cod_amount_minor > 0
                  then new.currency || ' ' || to_char(new.cod_amount_minor / 100.0, 'FM999,999,990')
                  else '0' end,
      'link', st.app_url || '/c/' || tok),
    'buyer_confirm:' || new.id::text);
  return null;
end $$;
revoke all on function private.parcels_buyer_link() from public, anon, authenticated;
create trigger parcels_buyer_link after insert on public.parcels
  for each row execute function private.parcels_buyer_link();

-- Resolve a token to its link row (locked). Same error for unknown and malformed tokens.
create function private.buyer_link_row(p_token text) returns public.buyer_links
language plpgsql security definer set search_path = '' as $$
declare
  l public.buyer_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32}$' then
    raise exception 'LINK_INVALID' using errcode = 'check_violation';
  end if;
  select * into l from public.buyer_links where token_hash = private.identity_hash('buyer_link', p_token)
  for update;
  if not found then
    raise exception 'LINK_INVALID' using errcode = 'check_violation';
  end if;
  if l.expires_at < now() then
    raise exception 'LINK_EXPIRED' using errcode = 'check_violation';
  end if;
  return l;
end $$;
revoke all on function private.buyer_link_row(text) from public, anon, authenticated;

-- What the buyer sees. Only this parcel; no seller or staff contact details.
create function public.buyer_link_view(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.buyer_links;
  p public.parcels;
  shop text;
  city text;
begin
  l := private.buyer_link_row(p_token);
  select * into p from public.parcels where id = l.parcel_id;
  select business_name into shop from public.sellers where id = p.seller_id;
  select name into city from public.cities where id = p.receiver_city_id;
  if l.opened_at is null then
    update public.buyer_links set opened_at = now() where parcel_id = l.parcel_id;
  end if;
  return jsonb_build_object(
    'awb', p.awb, 'shop', shop, 'name', p.receiver_name, 'address', p.receiver_address,
    'city', city, 'cod_minor', p.cod_amount_minor, 'currency', p.currency,
    'stage', case
      when p.state = 'CANCELLED' then 'cancelled'
      when p.state in ('DELIVERED') then 'delivered'
      when p.state in ('RTO_INITIATED', 'RTO_DELIVERED', 'LOST_DAMAGED') then 'closed'
      when p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then 'booked'
      else 'on_the_way' end,
    'confirmed', l.confirmed_at is not null, 'pin', l.pin_lat is not null,
    'landmark', l.landmark,
    'can_change', p.state not in ('DELIVERED', 'RTO_INITIATED', 'RTO_DELIVERED', 'LOST_DAMAGED', 'CANCELLED', 'OUT_FOR_DELIVERY')
                  and l.changes < 20,
    'can_cancel', p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED'));
end $$;

-- Buyer confirms, optionally with a location pin (phone GPS, accuracy up to 200 m) and a landmark.
create function public.buyer_link_confirm(
  p_token text, p_lat numeric default null, p_lng numeric default null,
  p_accuracy_m numeric default null, p_landmark text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.buyer_links;
  p public.parcels;
  lm text := nullif(btrim(coalesce(p_landmark, '')), '');
  has_pin boolean := p_lat is not null or p_lng is not null or p_accuracy_m is not null;
begin
  l := private.buyer_link_row(p_token);
  select * into p from public.parcels where id = l.parcel_id for update;
  if p.state in ('DELIVERED', 'RTO_INITIATED', 'RTO_DELIVERED', 'LOST_DAMAGED', 'CANCELLED', 'OUT_FOR_DELIVERY') then
    raise exception 'TOO_LATE' using errcode = 'check_violation';
  end if;
  if l.changes >= 20 then
    raise exception 'TOO_MANY_CHANGES' using errcode = 'check_violation';
  end if;
  if has_pin and (p_lat is null or p_lng is null or p_accuracy_m is null
      or abs(p_lat) > 90 or abs(p_lng) > 180 or p_accuracy_m <= 0) then
    raise exception 'PIN_INVALID' using errcode = 'check_violation';
  end if;
  if has_pin and p_accuracy_m > 200 then
    raise exception 'PIN_NOT_ACCURATE' using errcode = 'check_violation';
  end if;
  if lm is not null and char_length(lm) not between 2 and 200 then
    raise exception 'LANDMARK_LENGTH' using errcode = 'check_violation';
  end if;
  update public.buyer_links
  set confirmed_at = coalesce(confirmed_at, now()),
      pin_lat = case when has_pin then round(p_lat, 6) else pin_lat end,
      pin_lng = case when has_pin then round(p_lng, 6) else pin_lng end,
      pin_accuracy_m = case when has_pin then round(p_accuracy_m, 1) else pin_accuracy_m end,
      landmark = coalesce(lm, landmark),
      changes = changes + 1
  where parcel_id = l.parcel_id;
  insert into public.parcel_events (parcel_id, event_type, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'buyer_confirmed', case when has_pin then p_lat end, case when has_pin then p_lng end,
    case when has_pin then p_accuracy_m end, now(),
    jsonb_build_object('pin', has_pin, 'landmark', lm is not null));
  return jsonb_build_object('ok', true);
end $$;

-- Buyer cancels before pickup. Uses the existing edge to CANCELLED; the seller is emailed.
create function public.buyer_link_cancel(p_token text, p_reason public.buyer_cancel_reason) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.buyer_links;
  p public.parcels;
  owner public.profiles;
begin
  l := private.buyer_link_row(p_token);
  if p_reason is null then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  select * into p from public.parcels where id = l.parcel_id for update;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then
    raise exception 'TOO_LATE' using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'CANCELLED' where id = p.id;
  update public.buyer_links set cancelled_at = now(), cancel_reason = p_reason, changes = changes + 1
  where parcel_id = l.parcel_id;
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, reason_code, occurred_at)
  values (p.id, 'buyer_cancelled', p.state, 'CANCELLED', p_reason::text, now());
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (null, 'buyer_cancel', 'parcel', p.id::text, jsonb_build_object('state', p.state),
    jsonb_build_object('state', 'CANCELLED', 'reason', p_reason));
  select pr.* into owner from public.profiles pr join public.role_assignments ra on ra.profile_id = pr.id
  where ra.seller_id = p.seller_id and ra.role = 'seller_owner' and ra.revoked_at is null limit 1;
  if owner.email is not null then
    insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
    values ('EMAIL', owner.id, owner.email, 'buyer_cancelled', coalesce(owner.preferred_locale, 'ur'),
      jsonb_build_object('awb', p.awb, 'receiver', p.receiver_name, 'reason', p_reason::text),
      'buyer_cancelled:' || p.id::text);
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.buyer_link_view(text) from public;
revoke all on function public.buyer_link_confirm(text, numeric, numeric, numeric, text) from public;
revoke all on function public.buyer_link_cancel(text, public.buyer_cancel_reason) from public;
grant execute on function public.buyer_link_view(text) to anon, authenticated;
grant execute on function public.buyer_link_confirm(text, numeric, numeric, numeric, text) to anon, authenticated;
grant execute on function public.buyer_link_cancel(text, public.buyer_cancel_reason) to anon, authenticated;
