-- T-560 (ADR 0044, slice 2): marketplace catalogue. Admin-managed categories; seller listings, one
-- per fulfilment SKU per hub, so stock, picking, packing and COD stay in fulfilment (ADR 0036).
-- Every listing is checked by an admin before it goes live. No buyer pages, no cart and no money
-- change in this slice. All writes go through the functions below.

create table public.market_categories (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name_en    text not null check (length(trim(name_en)) between 2 and 60),
  name_ur    text not null check (length(trim(name_ur)) between 2 and 60),
  parent_id  uuid references public.market_categories (id),
  banned     boolean not null default false,
  active     boolean not null default true,
  sort       int not null default 100,
  created_at timestamptz not null default now()
);
comment on table public.market_categories is 'Marketplace categories (T-560). banned = never listable.';

insert into public.market_categories (slug, name_en, name_ur, sort) values
  ('clothing', 'Clothing', 'کپڑے', 10),
  ('shoes-bags', 'Shoes and bags', 'جوتے اور بیگ', 20),
  ('home-kitchen', 'Home and kitchen', 'گھر اور کچن', 30),
  ('beauty', 'Beauty and care', 'خوبصورتی اور دیکھ بھال', 40),
  ('mobile-accessories', 'Mobile accessories', 'موبائل کے لوازمات', 50),
  ('books-stationery', 'Books and stationery', 'کتابیں اور اسٹیشنری', 60),
  ('kids-toys', 'Kids and toys', 'بچے اور کھلونے', 70),
  ('packaged-food', 'Packaged food', 'پیک شدہ کھانا', 80);
insert into public.market_categories (slug, name_en, name_ur, banned, sort) values
  ('medicines', 'Medicines', 'ادویات', true, 900),
  ('weapons', 'Weapons and replicas', 'اسلحہ اور نقلی اسلحہ', true, 910);

create table public.market_listings (
  id                uuid primary key default gen_random_uuid(),
  seller_id         uuid not null references public.sellers (id),
  fulfilment_sku_id uuid not null references public.fulfilment_skus (id),
  node_id           uuid not null references public.nodes (id),
  category_id       uuid not null references public.market_categories (id),
  title_en          text not null check (length(trim(title_en)) between 3 and 120),
  title_ur          text check (title_ur is null or length(trim(title_ur)) between 3 and 120),
  description_en    text check (description_en is null or length(description_en) <= 2000),
  description_ur    text check (description_ur is null or length(description_ur) <= 2000),
  price_minor       bigint not null check (price_minor between 100 and 50000000),
  compare_at_minor  bigint check (compare_at_minor is null or compare_at_minor > price_minor),
  return_days       int not null default 7 check (return_days between 0 and 30),
  status            text not null default 'draft'
                    check (status in ('draft', 'review', 'live', 'paused', 'rejected', 'removed')),
  reject_reason     text check (reject_reason is null or length(reject_reason) between 5 and 500),
  submitted_at      timestamptz,
  reviewed_by       uuid references public.profiles (id),
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (fulfilment_sku_id, node_id)
);
comment on table public.market_listings is
  'Marketplace listing (T-560): one fulfilment SKU at one hub. Status: draft, review (waiting for an admin), live, paused, rejected, removed.';
create index market_listings_seller on public.market_listings (seller_id, status);
create index market_listings_review on public.market_listings (status, submitted_at) where status = 'review';
create trigger market_listings_touch before update on public.market_listings
  for each row execute function private.touch_updated_at();

alter table public.market_categories enable row level security;
alter table public.market_listings enable row level security;

-- Categories are public (buyer pages come in T-561); only active, non-banned ones are shown.
create policy mcat_read on public.market_categories for select to anon, authenticated
  using (active and not banned);
create policy mcat_admin_read on public.market_categories for select to authenticated
  using ((select private.is_admin()));
grant select on public.market_categories to anon, authenticated;

-- Listings: the seller reads their own; admins read all. Buyers get live listings in T-561.
create policy mlist_read on public.market_listings for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin()));
grant select on public.market_listings to authenticated;

-- Seller: create or edit a listing. Saving a change always goes back to draft or review, so an
-- admin sees every change before buyers do.
create function public.save_market_listing(
  p_seller uuid, p_sku uuid, p_node uuid, p_category uuid,
  p_title_en text, p_title_ur text, p_description_en text, p_description_ur text,
  p_price_minor bigint, p_compare_at_minor bigint, p_return_days int, p_submit boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  cur public.market_listings;
  t_en text := nullif(trim(coalesce(p_title_en, '')), '');
  t_ur text := nullif(trim(coalesce(p_title_ur, '')), '');
  d_en text := nullif(trim(coalesce(p_description_en, '')), '');
  d_ur text := nullif(trim(coalesce(p_description_ur, '')), '');
  next_status text := case when coalesce(p_submit, false) then 'review' else 'draft' end;
begin
  if p_seller is null or p_seller not in (select private.my_seller_ids()) then
    raise exception 'NOT_YOUR_SELLER' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.fulfilment_skus s where s.id = p_sku and s.seller_id = p_seller and s.active) then
    return 'sku';
  end if;
  if not exists (select 1 from public.fulfilment_bins b where b.node_id = p_node and b.seller_id = p_seller and b.active) then
    return 'node';
  end if;
  if not exists (select 1 from public.market_categories c where c.id = p_category and c.active and not c.banned) then
    return 'category';
  end if;
  if t_en is null or length(t_en) not between 3 and 120 then return 'title'; end if;
  if t_ur is not null and length(t_ur) not between 3 and 120 then return 'title'; end if;
  if length(coalesce(d_en, '')) > 2000 or length(coalesce(d_ur, '')) > 2000 then return 'description'; end if;
  if p_price_minor is null or p_price_minor not between 100 and 50000000 then return 'price'; end if;
  if p_compare_at_minor is not null and p_compare_at_minor <= p_price_minor then return 'compare_at'; end if;
  if coalesce(p_return_days, 7) not between 0 and 30 then return 'return_days'; end if;

  -- Lock an existing listing for this SKU at this hub (a removed one comes back and is checked again).
  select * into cur from public.market_listings where fulfilment_sku_id = p_sku and node_id = p_node for update;
  insert into public.market_listings (seller_id, fulfilment_sku_id, node_id, category_id, title_en, title_ur,
    description_en, description_ur, price_minor, compare_at_minor, return_days, status, submitted_at)
  values (p_seller, p_sku, p_node, p_category, t_en, t_ur, d_en, d_ur, p_price_minor, p_compare_at_minor,
    coalesce(p_return_days, 7), next_status, case when next_status = 'review' then now() end)
  on conflict (fulfilment_sku_id, node_id) do update set
    category_id = excluded.category_id, title_en = excluded.title_en, title_ur = excluded.title_ur,
    description_en = excluded.description_en, description_ur = excluded.description_ur,
    price_minor = excluded.price_minor, compare_at_minor = excluded.compare_at_minor,
    return_days = excluded.return_days, status = excluded.status, submitted_at = excluded.submitted_at,
    reject_reason = null, reviewed_by = null, reviewed_at = null;
  return next_status;
end $$;

-- Seller: submit a draft or rejected listing, pause or resume a live one, or remove it.
create function public.set_market_listing_state(p_listing uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.market_listings;
begin
  select * into l from public.market_listings where id = p_listing for update;
  if not found or l.seller_id not in (select private.my_seller_ids()) then return 'not_found'; end if;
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

-- Admin: approve (goes live) or reject with a reason the seller sees.
create function public.moderate_market_listing(p_listing uuid, p_decision text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.market_listings; why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into l from public.market_listings where id = p_listing for update;
  if not found then return 'not_found'; end if;
  if l.status <> 'review' then return 'not_in_review'; end if;
  if p_decision = 'approve' then
    if exists (select 1 from public.market_categories c where c.id = l.category_id and (c.banned or not c.active)) then
      return 'category';
    end if;
    update public.market_listings set status = 'live', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = null
    where id = l.id;
  elsif p_decision = 'reject' then
    if why is null or length(why) not between 5 and 500 then return 'reason'; end if;
    update public.market_listings set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), reject_reason = why
    where id = l.id;
  else
    return 'decision';
  end if;
  return 'ok';
end $$;

-- Admin queue: listings by status with seller, SKU, hub and category names.
create function public.market_listing_queue(p_status text default 'review') returns table (
  id uuid, status text, title_en text, title_ur text, description_en text, description_ur text,
  price_minor bigint, compare_at_minor bigint, return_days int, submitted_at timestamptz,
  reject_reason text, seller_name text, sku_code text, sku_name text, hub_code text,
  category_en text, category_ur text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return query
  select l.id, l.status, l.title_en, l.title_ur, l.description_en, l.description_ur, l.price_minor,
    l.compare_at_minor, l.return_days, l.submitted_at, l.reject_reason, s.business_name, k.code, k.name,
    n.code, c.name_en, c.name_ur
  from public.market_listings l
  join public.sellers s on s.id = l.seller_id
  join public.fulfilment_skus k on k.id = l.fulfilment_sku_id
  join public.nodes n on n.id = l.node_id
  join public.market_categories c on c.id = l.category_id
  where l.status = coalesce(p_status, 'review')
  order by l.submitted_at nulls last, l.created_at
  limit 200;
end $$;

revoke all on function public.save_market_listing(uuid, uuid, uuid, uuid, text, text, text, text, bigint, bigint, int, boolean),
  public.set_market_listing_state(uuid, text), public.moderate_market_listing(uuid, text, text),
  public.market_listing_queue(text) from public, anon;
grant execute on function public.save_market_listing(uuid, uuid, uuid, uuid, text, text, text, text, bigint, bigint, int, boolean),
  public.set_market_listing_state(uuid, text), public.moderate_market_listing(uuid, text, text),
  public.market_listing_queue(text) to authenticated;
