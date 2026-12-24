-- T-568 (founder vision, 24 Dec): every local shopkeeper on the marketplace, photo first.
--   * A shop (Dukaan OS `shops`, T-570) gets a public profile: photo, area/bazaar, hours, optional
--     map pin, call and WhatsApp. The profile is checked by an admin before buyers see it.
--   * A shop lists products straight from the phone: 1–3 photos, title and price required;
--     details, category and "in stock" optional. A listing has a source: 'fulfilment' (T-560,
--     unchanged: seller + SKU + hub) or 'shop' (this slice: shop, no SKU, no hub).
--   * Photos live in a private bucket `shop-photos`, one folder per shop. Shop members upload;
--     shop members and admins read; anyone reads a photo only once it belongs to a live profile
--     or a live listing (so nothing unchecked is ever public).
--   * No cart, no money, no parcel rules. T-560 functions keep their behaviour for fulfilment
--     listings (proved in supabase/tests/local_shops_marketplace.test.sql and the T-560 test).

-- Listings: add the source and the shop; fulfilment columns become optional only for shop listings.
alter table public.market_listings
  add column source text not null default 'fulfilment' check (source in ('fulfilment', 'shop')),
  add column shop_id uuid references public.shops (id),
  add column shop_item_id uuid references public.shop_items (id) on delete set null,
  add column stock_available boolean not null default true;
alter table public.market_listings
  alter column seller_id drop not null,
  alter column fulfilment_sku_id drop not null,
  alter column node_id drop not null,
  alter column category_id drop not null,
  alter column title_en drop not null;
alter table public.market_listings add constraint market_listing_source_shape check (
  (source = 'fulfilment' and seller_id is not null and fulfilment_sku_id is not null and node_id is not null
     and category_id is not null and title_en is not null and shop_id is null)
  or (source = 'shop' and shop_id is not null and seller_id is null and fulfilment_sku_id is null
     and node_id is null and (title_en is not null or title_ur is not null)));
create index market_listings_shop on public.market_listings (shop_id, status) where shop_id is not null;

create table public.market_listing_photos (
  id          bigint generated always as identity primary key,
  listing_id  uuid not null references public.market_listings (id) on delete cascade,
  path        text not null unique,
  sort        int not null default 0 check (sort between 0 and 2),
  created_at  timestamptz not null default now()
);
create index market_listing_photos_listing on public.market_listing_photos (listing_id, sort);

create table public.shop_profiles (
  shop_id        uuid primary key references public.shops (id) on delete cascade,
  area           text check (area is null or char_length(btrim(area)) between 2 and 80),
  hours          text check (hours is null or char_length(hours) <= 80),
  about          text check (about is null or char_length(about) <= 300),
  lat            numeric(9, 6) check (lat is null or lat between 23 and 38),
  lng            numeric(9, 6) check (lng is null or lng between 60 and 78),
  photo_path     text,
  show_phone     boolean not null default true,
  status         text not null default 'draft' check (status in ('draft', 'review', 'live', 'rejected')),
  reject_reason  text check (reject_reason is null or char_length(reject_reason) between 5 and 500),
  submitted_at   timestamptz,
  reviewed_by    uuid references public.profiles (id),
  reviewed_at    timestamptz,
  updated_at     timestamptz not null default now(),
  check ((lat is null) = (lng is null))
);
comment on table public.shop_profiles is
  'Public shop profile (T-568). Status draft, review (waiting for an admin), live, rejected.';
create index shop_profiles_review on public.shop_profiles (status, submitted_at) where status = 'review';

alter table public.market_listing_photos enable row level security;
alter table public.shop_profiles enable row level security;
revoke all on public.market_listing_photos, public.shop_profiles from anon, authenticated;

-- Helpers. The caller's shop membership (any role) and owner check, usable from policies.
create function private.is_my_shop(p_shop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_shop is not null and exists (
    select 1 from public.shop_members m where m.shop_id = p_shop and m.profile_id = (select auth.uid()));
$$;

-- Folder name -> shop, without a cast error on junk paths.
create function private.shop_photo_shop(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(p_name))[1])::uuid end
$$;

-- A photo is public only when a live profile or a live shop listing uses it.
create function private.shop_photo_is_public(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shop_profiles p where p.photo_path = p_name and p.status = 'live')
      or exists (select 1 from public.market_listing_photos ph
                   join public.market_listings l on l.id = ph.listing_id
                  where ph.path = p_name and l.status = 'live' and l.source = 'shop');
$$;

revoke all on function private.is_my_shop(uuid), private.shop_photo_shop(text), private.shop_photo_is_public(text) from public;
grant execute on function private.is_my_shop(uuid), private.shop_photo_shop(text) to authenticated;
grant execute on function private.shop_photo_is_public(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-photos', 'shop-photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy shop_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'shop-photos' and (select private.is_my_shop(private.shop_photo_shop(name))));
create policy shop_photos_member_read on storage.objects for select to authenticated using (
  bucket_id = 'shop-photos' and ((select private.is_my_shop(private.shop_photo_shop(name))) or (select private.is_admin())));
create policy shop_photos_public_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'shop-photos' and private.shop_photo_is_public(name));

-- Listings: shop members also read their shop's listings (T-560 rule kept for sellers and admins).
drop policy mlist_read on public.market_listings;
create policy mlist_read on public.market_listings for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin())
  or (shop_id is not null and (select private.is_my_shop(shop_id))));

-- A photo path the caller may attach: in the shop's folder and already uploaded.
create function private.shop_photo_ok(p_shop uuid, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path is not null and private.shop_photo_shop(p_path) = p_shop
     and exists (select 1 from storage.objects o where o.bucket_id = 'shop-photos' and o.name = p_path);
$$;
revoke all on function private.shop_photo_ok(uuid, text) from public, anon, authenticated;

-- Owner: open the shop if needed (same rules as create_my_shop) and return its id.
create function public.ensure_my_shop(p_name text, p_city text default null, p_phone text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); sid uuid;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege'; end if;
  select id into sid from public.shops where owner_id = uid;
  if found then return sid; end if;
  insert into public.shops (owner_id, name, city, phone)
  values (uid, btrim(p_name), nullif(btrim(coalesce(p_city, '')), ''), nullif(btrim(coalesce(p_phone, '')), ''))
  returning id into sid;
  insert into public.shop_members (shop_id, profile_id, role) values (sid, uid, 'owner');
  return sid;
end $$;

-- Owner: save the public profile. A change of name or photo (or a first save) goes to an admin;
-- area, hours, about, pin and phone change straight away on a live profile.
create function public.save_shop_profile(
  p_name text, p_city text, p_phone text, p_area text, p_hours text, p_about text,
  p_lat numeric, p_lng numeric, p_photo_path text, p_show_phone boolean, p_submit boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); s public.shops; cur public.shop_profiles; found_cur boolean;
  v_name text := btrim(coalesce(p_name, '')); v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), ''); next_status text;
begin
  select * into s from public.shops where owner_id = uid;
  if not found then return 'no_shop'; end if;
  if char_length(v_name) not between 2 and 80 then return 'name'; end if;
  if v_phone is not null and v_phone !~ '^\+92[0-9]{10}$' then return 'phone'; end if;
  if p_area is not null and btrim(p_area) <> '' and char_length(btrim(p_area)) not between 2 and 80 then return 'area'; end if;
  if char_length(coalesce(p_hours, '')) > 80 then return 'hours'; end if;
  if char_length(coalesce(p_about, '')) > 300 then return 'about'; end if;
  if (p_lat is null) <> (p_lng is null) or (p_lat is not null and (p_lat not between 23 and 38 or p_lng not between 60 and 78)) then
    return 'pin';
  end if;
  if v_photo is null or not private.shop_photo_ok(s.id, v_photo) then return 'photo'; end if;

  select * into cur from public.shop_profiles where shop_id = s.id for update;
  found_cur := found;
  if found_cur and cur.status = 'live' and cur.photo_path = v_photo and s.name = v_name then
    next_status := 'live';
  elsif coalesce(p_submit, false) then
    next_status := 'review';
  else
    next_status := 'draft';
  end if;

  update public.shops set name = v_name, city = nullif(btrim(coalesce(p_city, '')), ''), phone = v_phone where id = s.id;
  insert into public.shop_profiles (shop_id, area, hours, about, lat, lng, photo_path, show_phone, status, submitted_at)
  values (s.id, nullif(btrim(coalesce(p_area, '')), ''), nullif(btrim(coalesce(p_hours, '')), ''),
          nullif(btrim(coalesce(p_about, '')), ''), p_lat, p_lng, v_photo, coalesce(p_show_phone, true), next_status,
          case when next_status = 'review' then now() end)
  on conflict (shop_id) do update set
    area = excluded.area, hours = excluded.hours, about = excluded.about, lat = excluded.lat, lng = excluded.lng,
    photo_path = excluded.photo_path, show_phone = excluded.show_phone, status = excluded.status,
    submitted_at = case when excluded.status = 'review' then now() else public.shop_profiles.submitted_at end,
    reject_reason = case when excluded.status = 'live' then public.shop_profiles.reject_reason end,
    reviewed_by = case when excluded.status = 'live' then public.shop_profiles.reviewed_by end,
    reviewed_at = case when excluded.status = 'live' then public.shop_profiles.reviewed_at end,
    updated_at = now();
  return next_status;
end $$;

-- Shop member: create or edit a product listing. Title (any language), price and 1–3 photos are
-- required; every save goes back to draft or review so an admin sees each change.
create function public.save_shop_listing(
  p_listing uuid, p_category uuid, p_title text, p_details text, p_price_minor bigint,
  p_stock_available boolean, p_photos text[], p_item uuid, p_submit boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid; cur public.market_listings; lid uuid; ph text; i int := 0;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  is_ur boolean; is_ur_d boolean;
  next_status text := case when coalesce(p_submit, false) then 'review' else 'draft' end;
  photos text[] := coalesce(p_photos, '{}');
begin
  select m.shop_id into sid from public.shop_members m where m.profile_id = (select auth.uid())
  order by (m.role = 'owner') desc, m.created_at limit 1;
  if sid is null then return jsonb_build_object('code', 'no_shop'); end if;
  if v_title is null or char_length(v_title) not between 3 and 120 then return jsonb_build_object('code', 'title'); end if;
  if char_length(coalesce(v_details, '')) > 2000 then return jsonb_build_object('code', 'description'); end if;
  if p_price_minor is null or p_price_minor not between 100 and 50000000 then return jsonb_build_object('code', 'price'); end if;
  if p_category is not null and not exists (
    select 1 from public.market_categories c where c.id = p_category and c.active and not c.banned) then
    return jsonb_build_object('code', 'category');
  end if;
  if cardinality(photos) not between 1 and 3 then return jsonb_build_object('code', 'photos'); end if;
  foreach ph in array photos loop
    if not private.shop_photo_ok(sid, ph) then return jsonb_build_object('code', 'photos'); end if;
  end loop;
  if p_item is not null and not exists (select 1 from public.shop_items it where it.id = p_item and it.shop_id = sid) then
    return jsonb_build_object('code', 'item');
  end if;
  is_ur := v_title ~ '[\u0600-\u06FF]';
  is_ur_d := v_details is not null and v_details ~ '[\u0600-\u06FF]';

  if p_listing is not null then
    select * into cur from public.market_listings where id = p_listing for update;
    if not found or cur.source <> 'shop' or cur.shop_id <> sid then return jsonb_build_object('code', 'not_found'); end if;
    update public.market_listings set
      category_id = p_category,
      title_en = case when is_ur then null else v_title end,
      title_ur = case when is_ur then v_title end,
      description_en = case when is_ur_d then null else v_details end,
      description_ur = case when is_ur_d then v_details end,
      price_minor = p_price_minor, compare_at_minor = null,
      stock_available = coalesce(p_stock_available, true), shop_item_id = p_item,
      status = case when cur.status = 'removed' and not coalesce(p_submit, false) then 'draft' else next_status end,
      submitted_at = case when next_status = 'review' then now() end,
      reject_reason = null, reviewed_by = null, reviewed_at = null
    where id = cur.id;
    lid := cur.id;
    delete from public.market_listing_photos where listing_id = lid;
  else
    if (select count(*) from public.market_listings l where l.shop_id = sid and l.status <> 'removed') >= 500 then
      return jsonb_build_object('code', 'too_many');
    end if;
    insert into public.market_listings (source, shop_id, shop_item_id, category_id, title_en, title_ur,
      description_en, description_ur, price_minor, stock_available, status, submitted_at)
    values ('shop', sid, p_item, p_category, case when is_ur then null else v_title end, case when is_ur then v_title end,
      case when is_ur_d then null else v_details end, case when is_ur_d then v_details end,
      p_price_minor, coalesce(p_stock_available, true), next_status,
      case when next_status = 'review' then now() end)
    returning id into lid;
  end if;
  foreach ph in array photos loop
    insert into public.market_listing_photos (listing_id, path, sort) values (lid, ph, i);
    i := i + 1;
  end loop;
  return jsonb_build_object('code', next_status, 'id', lid);
exception when unique_violation then
  return jsonb_build_object('code', 'photos');
end $$;

-- Shop member: mark a product in or out of stock (no new check needed; nothing else changes).
create function public.set_shop_listing_stock(p_listing uuid, p_available boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.market_listings;
begin
  select * into l from public.market_listings where id = p_listing for update;
  if not found or l.source <> 'shop' or not private.is_my_shop(l.shop_id) then return 'not_found'; end if;
  update public.market_listings set stock_available = coalesce(p_available, true) where id = l.id;
  return 'ok';
end $$;

-- Seller or shop member: submit, pause, resume or remove a listing. Same steps as T-560.
create or replace function public.set_market_listing_state(p_listing uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.market_listings;
begin
  select * into l from public.market_listings where id = p_listing for update;
  if not found or not (
    (l.source = 'fulfilment' and l.seller_id in (select private.my_seller_ids()))
    or (l.source = 'shop' and private.is_my_shop(l.shop_id))) then
    return 'not_found';
  end if;
  if p_action = 'submit' and l.status in ('draft', 'rejected') then
    update public.market_listings set status = 'review', submitted_at = now(), reject_reason = null where id = l.id;
  elsif p_action = 'pause' and l.status = 'live' then
    update public.market_listings set status = 'paused' where id = l.id;
  elsif p_action = 'resume' and l.status = 'paused' then
    update public.market_listings set status = 'live' where id = l.id;
  elsif p_action = 'remove' and l.status <> 'removed' then
    update public.market_listings set status = 'removed' where id = l.id;
  else
    return 'not_allowed';
  end if;
  return 'ok';
end $$;

-- Shop member: the shop, its profile, its listings with photo paths, and Dukaan items to import.
create function public.my_shop_market() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sid uuid; j jsonb;
begin
  select m.shop_id into sid from public.shop_members m where m.profile_id = (select auth.uid())
  order by (m.role = 'owner') desc, m.created_at limit 1;
  if sid is null then return null; end if;
  select jsonb_build_object(
    'shop', jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'phone', s.phone,
      'is_owner', s.owner_id = (select auth.uid())),
    'profile', (select to_jsonb(p) - 'shop_id' - 'reviewed_by' from public.shop_profiles p where p.shop_id = s.id),
    'listings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'title', coalesce(l.title_ur, l.title_en), 'details', coalesce(l.description_ur, l.description_en),
        'price_minor', l.price_minor, 'category_id', l.category_id, 'stock_available', l.stock_available,
        'status', l.status, 'reject_reason', l.reject_reason, 'shop_item_id', l.shop_item_id,
        'photos', coalesce((select jsonb_agg(ph.path order by ph.sort) from public.market_listing_photos ph
                             where ph.listing_id = l.id), '[]'::jsonb))
        order by l.created_at desc)
      from public.market_listings l where l.shop_id = s.id and l.status <> 'removed'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', coalesce(i.name_ur, i.name_en), 'sell_price_minor', i.sell_price_minor)
        order by coalesce(i.name_ur, i.name_en))
      from public.shop_items i where i.shop_id = s.id
        and not exists (select 1 from public.market_listings l2 where l2.shop_item_id = i.id and l2.status <> 'removed')),
      '[]'::jsonb))
  into j from public.shops s where s.id = sid;
  return j;
end $$;

-- Admin: shop profiles waiting for a check, and the decision.
create function public.shop_profile_queue() returns table (
  shop_id uuid, name text, city text, area text, hours text, about text, phone text, photo_path text,
  submitted_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege'; end if;
  return query
  select p.shop_id, s.name, s.city, p.area, p.hours, p.about, s.phone, p.photo_path, p.submitted_at
    from public.shop_profiles p join public.shops s on s.id = p.shop_id
   where p.status = 'review' order by p.submitted_at nulls last limit 200;
end $$;

create function public.moderate_shop_profile(p_shop uuid, p_decision text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.shop_profiles; why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege'; end if;
  select * into p from public.shop_profiles where shop_id = p_shop for update;
  if not found then return 'not_found'; end if;
  if p.status <> 'review' then return 'not_in_review'; end if;
  if p_decision = 'approve' then
    update public.shop_profiles set status = 'live', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = null
    where shop_id = p_shop;
  elsif p_decision = 'reject' then
    if why is null or char_length(why) not between 5 and 500 then return 'reason'; end if;
    update public.shop_profiles set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = why
    where shop_id = p_shop;
  else
    return 'decision';
  end if;
  return 'ok';
end $$;

-- Admin queue for listings: now shows both sources. Same columns as T-560 plus source, shop and
-- photo paths; fulfilment rows are unchanged.
drop function public.market_listing_queue(text);
create function public.market_listing_queue(p_status text default 'review') returns table (
  id uuid, status text, title_en text, title_ur text, description_en text, description_ur text,
  price_minor bigint, compare_at_minor bigint, return_days int, submitted_at timestamptz,
  reject_reason text, seller_name text, sku_code text, sku_name text, hub_code text,
  category_en text, category_ur text, source text, shop_name text, shop_city text, photo_paths text[]
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return query
  select l.id, l.status, l.title_en, l.title_ur, l.description_en, l.description_ur, l.price_minor,
    l.compare_at_minor, l.return_days, l.submitted_at, l.reject_reason, s.business_name, k.code, k.name,
    n.code, c.name_en, c.name_ur, l.source, sh.name, sh.city,
    coalesce((select array_agg(ph.path order by ph.sort) from public.market_listing_photos ph where ph.listing_id = l.id),
             '{}'::text[])
  from public.market_listings l
  left join public.sellers s on s.id = l.seller_id
  left join public.fulfilment_skus k on k.id = l.fulfilment_sku_id
  left join public.nodes n on n.id = l.node_id
  left join public.market_categories c on c.id = l.category_id
  left join public.shops sh on sh.id = l.shop_id
  where l.status = coalesce(p_status, 'review')
  order by l.submitted_at nulls last, l.created_at
  limit 200;
end $$;

-- Public: a live shop with its live products. Phone only if the shopkeeper chose to show it.
create function public.market_shop_public(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'city', s.city, 'area', p.area, 'hours', p.hours, 'about', p.about,
    'lat', p.lat, 'lng', p.lng, 'photo', p.photo_path,
    'phone', case when p.show_phone then s.phone end,
    'products', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'title', coalesce(l.title_ur, l.title_en), 'details', coalesce(l.description_ur, l.description_en),
        'price_minor', l.price_minor, 'stock_available', l.stock_available,
        'category', (select c.slug from public.market_categories c where c.id = l.category_id),
        'photos', coalesce((select jsonb_agg(ph.path order by ph.sort) from public.market_listing_photos ph
                             where ph.listing_id = l.id), '[]'::jsonb))
        order by l.stock_available desc, l.reviewed_at desc nulls last)
      from public.market_listings l
      left join public.market_categories c2 on c2.id = l.category_id
      where l.shop_id = s.id and l.source = 'shop' and l.status = 'live'
        and (c2.id is null or (c2.active and not c2.banned))), '[]'::jsonb))
  from public.shops s join public.shop_profiles p on p.shop_id = s.id
  where s.id = p_shop and p.status = 'live';
$$;

revoke all on function public.ensure_my_shop(text, text, text),
  public.save_shop_profile(text, text, text, text, text, text, numeric, numeric, text, boolean, boolean),
  public.save_shop_listing(uuid, uuid, text, text, bigint, boolean, text[], uuid, boolean),
  public.set_shop_listing_stock(uuid, boolean), public.my_shop_market(), public.shop_profile_queue(),
  public.moderate_shop_profile(uuid, text, text), public.market_listing_queue(text),
  public.market_shop_public(uuid) from public, anon;
grant execute on function public.ensure_my_shop(text, text, text),
  public.save_shop_profile(text, text, text, text, text, text, numeric, numeric, text, boolean, boolean),
  public.save_shop_listing(uuid, uuid, text, text, bigint, boolean, text[], uuid, boolean),
  public.set_shop_listing_stock(uuid, boolean), public.my_shop_market(), public.shop_profile_queue(),
  public.moderate_shop_profile(uuid, text, text), public.market_listing_queue(text) to authenticated;
grant execute on function public.market_shop_public(uuid) to anon, authenticated;
