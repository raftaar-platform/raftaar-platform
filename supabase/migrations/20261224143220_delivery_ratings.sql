-- T-535: the buyer rates the delivery (1-5 stars, optional comment) from a private link emailed
-- after delivery. Gives riders a score, gives ops early warning, and completes the rider
-- referral rule from the approved research ("rating 4.5 or more", ADR 0038).
--   * Link token: 32 random characters; only a keyed hash is stored (like the buyer link).
--   * One rating per parcel; the link works for 14 days.
--   * A rider's score counts once they have 10 ratings (fewer is too few to judge).
--   * Rider referral: when the referrer reward is due, a new rider with 10+ ratings averaging
--     under 4.5 is flagged "low_rating" for finance instead of being paid automatically.

create table public.delivery_ratings (
  parcel_id   uuid primary key references public.parcels (id) on delete restrict,
  rider_id    uuid references public.riders (profile_id),
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '14 days',
  stars       smallint check (stars between 1 and 5),
  comment     text check (comment is null or char_length(comment) <= 300),
  rated_at    timestamptz,
  created_at  timestamptz not null default now(),
  check ((stars is null) = (rated_at is null))
);
create index delivery_ratings_rider on public.delivery_ratings (rider_id) where stars is not null;

alter table public.delivery_ratings enable row level security;
create policy rating_read on public.delivery_ratings for select to authenticated using (
  rider_id = (select auth.uid())
  or parcel_id in (select id from public.parcels where seller_id in (select private.my_seller_ids()))
  or (select private.has_any_role(array['super_admin', 'admin', 'hub_manager']::public.app_role[])));
grant select (parcel_id, rider_id, stars, comment, rated_at, created_at) on public.delivery_ratings to authenticated;

insert into public.email_templates (template, locale, subject, body) values
('delivery_rating', 'en', 'How was your delivery? ({{awb}})',
 E'Assalam-o-Alaikum {{name}},\n\nYour parcel {{awb}} from {{shop}} was delivered. How was it? Tap a star — it takes five seconds:\n{{link}}\n\nYour answer helps us reward good riders.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('delivery_rating', 'ur', 'Raftaar Express: آپ کی ڈیلیوری کیسی رہی؟ ({{awb}})',
 E'السلام علیکم {{name}}،\n\n{{shop}} کا آپ کا پارسل {{awb}} ڈیلیور ہو گیا۔ ڈیلیوری کیسی رہی؟ ایک ستارہ دبائیں، صرف پانچ سیکنڈ:\n{{link}}\n\nآپ کے جواب سے اچھے رائیڈرز کو انعام ملتا ہے۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

-- Delivered with a buyer email: make the rating link and queue the email.
create function private.parcels_rating_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st public.email_settings; tok text; shop text;
begin
  select * into st from public.email_settings where id;
  if new.receiver_email is null or not coalesce(st.buyer_links_enabled, false) then return new; end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.delivery_ratings (parcel_id, rider_id, token_hash)
  values (new.id, new.assigned_rider_id, private.identity_hash('delivery_rating', tok))
  on conflict (parcel_id) do nothing;
  if not found then return new; end if;
  select business_name into shop from public.sellers where id = new.seller_id;
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', new.receiver_email, 'delivery_rating', 'ur',
    jsonb_build_object('awb', new.awb, 'shop', shop, 'name', new.receiver_name, 'link', st.app_url || '/r/' || tok),
    'delivery_rating:' || new.id::text);
  return new;
end $$;
create trigger parcels_rating_link after update of state on public.parcels
  for each row when (new.state = 'DELIVERED' and old.state is distinct from 'DELIVERED')
  execute function private.parcels_rating_link();

-- Buyer (no sign-in; the link is the key): what is being rated.
create function public.rating_view(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.delivery_ratings; p public.parcels; shop text;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{32}$' then raise exception 'LINK_INVALID' using errcode = 'no_data_found'; end if;
  select * into r from public.delivery_ratings where token_hash = private.identity_hash('delivery_rating', p_token);
  if not found or r.expires_at < now() then raise exception 'LINK_INVALID' using errcode = 'no_data_found'; end if;
  select * into p from public.parcels where id = r.parcel_id;
  select business_name into shop from public.sellers where id = p.seller_id;
  return jsonb_build_object('awb', p.awb, 'shop', shop, 'rated', r.stars is not null, 'stars', r.stars);
end $$;

create function public.rate_delivery(p_token text, p_stars int, p_comment text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.delivery_ratings;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{32}$' then return 'invalid'; end if;
  select * into r from public.delivery_ratings where token_hash = private.identity_hash('delivery_rating', p_token) for update;
  if not found or r.expires_at < now() then return 'invalid'; end if;
  if r.stars is not null then return 'already'; end if;
  if p_stars is null or p_stars not between 1 and 5 then return 'stars'; end if;
  update public.delivery_ratings set stars = p_stars, comment = nullif(left(btrim(coalesce(p_comment, '')), 300), ''),
    rated_at = now() where parcel_id = r.parcel_id;
  return 'ok';
end $$;

-- A rider's score: average of their ratings, only once there are 10 or more.
create function private.rider_rating(p_rider uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('count', count(*), 'average',
    case when count(*) >= 10 then round(avg(stars)::numeric, 2) end)
  from public.delivery_ratings where rider_id = p_rider and stars is not null
$$;

create function public.my_rider_rating() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.rider_rating((select auth.uid()))
$$;

-- Rider referral: the "rating 4.5 or more" rule, applied when the referrer reward falls due.
create or replace function private.release_due_rider_referrals() returns int
language plpgsql security definer set search_path = '' as $$
declare r public.rider_referrals; k int := 0; rt jsonb;
begin
  for r in select * from public.rider_referrals where status = 'HELD' and release_after <= now() and flags = '{}' for update skip locked loop
    if private.rider_cash_minor(r.referred_rider_id) <> 0 then
      update public.rider_referrals set flags = array['cash_not_handed_in'] where referred_rider_id = r.referred_rider_id;
      continue;
    end if;
    rt := private.rider_rating(r.referred_rider_id);
    if (rt ->> 'average') is not null and (rt ->> 'average')::numeric < 4.5 then
      update public.rider_referrals set flags = array['low_rating'] where referred_rider_id = r.referred_rider_id;
      continue;
    end if;
    perform private.post_rider_referral_credit(r.referred_rider_id, 'REFERRER', r.referrer_rider_id, 150000);
    update public.rider_referrals set status = 'RELEASED', released_at = now() where referred_rider_id = r.referred_rider_id;
    k := k + 1;
  end loop;
  return k;
end $$;

revoke all on function private.rider_rating(uuid) from public, anon, authenticated;
revoke all on function public.rating_view(text), public.rate_delivery(text, int, text) from public;
grant execute on function public.rating_view(text), public.rate_delivery(text, int, text) to anon, authenticated;
revoke all on function public.my_rider_rating() from public, anon;
grant execute on function public.my_rider_rating() to authenticated;
