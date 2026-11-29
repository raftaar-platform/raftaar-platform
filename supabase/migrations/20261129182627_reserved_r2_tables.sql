-- T-026: reserved Release 2 tables (Dukaan OS, B2B sourcing, buyer trust).
--
-- Created now so Release 1 data (parcels, sellers, cities) can link to them later
-- without a breaking migration. No RPCs and no app screens use them yet. RLS is on
-- from day one: sellers manage only their own catalogue and stock; buyer and supplier
-- records are admin-only.

create type public.stock_unit as enum ('piece', 'dozen', 'kg', 'gram', 'metre', 'litre');
create type public.supplier_kind as enum ('manufacturer', 'wholesaler', 'distributor', 'farmer');

-- Buyers: the people receiving parcels, recognised across sellers by phone.
create table public.buyers (
  id            uuid primary key default gen_random_uuid(),
  country_code  char(2) not null references public.countries (code),
  phone         text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email         text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name          text,
  created_at    timestamptz not null default now(),
  unique (country_code, phone)
);
comment on table public.buyers is 'RESERVED (Release 2): buyer identity across sellers. Admin-only.';

create table public.buyer_scores (
  buyer_id         uuid primary key references public.buyers (id) on delete cascade,
  delivered_count  int not null default 0 check (delivered_count >= 0),
  returned_count   int not null default 0 check (returned_count >= 0),
  refused_count    int not null default 0 check (refused_count >= 0),
  score            smallint not null default 50 check (score between 0 and 100),
  updated_at       timestamptz not null default now()
);
comment on table public.buyer_scores is 'RESERVED (Release 2): delivery reliability score (0-100). Admin-only.';

-- Suppliers for B2B sourcing and the agri marketplace.
create table public.suppliers (
  id             uuid primary key default gen_random_uuid(),
  country_code   char(2) not null references public.countries (code),
  business_name  text not null check (length(business_name) between 2 and 160),
  kind           public.supplier_kind not null,
  city_id        uuid references public.cities (id),
  contact_phone  text check (contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  verified       boolean not null default false,
  created_at     timestamptz not null default now()
);
comment on table public.suppliers is 'RESERVED (Release 2): manufacturers, wholesalers, distributors and farmers. Admin-only.';

-- Products in a seller's catalogue. Sold by piece, weight, length or volume;
-- colour, size and similar go in attributes.
create table public.products (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references public.sellers (id) on delete cascade,
  sku              text not null check (sku ~ '^[A-Za-z0-9._-]{1,40}$'),
  name             text not null check (length(name) between 2 and 160),
  unit             public.stock_unit not null default 'piece',
  attributes       jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  supplier_id      uuid references public.suppliers (id),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (seller_id, sku)
);
comment on table public.products is 'RESERVED (Release 2, Dukaan OS): seller catalogue.';
create trigger products_touch before update on public.products
  for each row execute function private.touch_updated_at();

-- Where stock sits: a seller's shop or store room, or a Raftaar node (fulfilment).
create table public.warehouses (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid references public.sellers (id) on delete cascade,
  node_id     uuid references public.nodes (id),
  name        text not null check (length(name) between 2 and 120),
  city_id     uuid not null references public.cities (id),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint warehouse_has_one_owner check ((seller_id is null) <> (node_id is null))
);
comment on table public.warehouses is 'RESERVED (Release 2): seller shops/store rooms or Raftaar fulfilment nodes.';

-- Stock per product per warehouse. Quantities allow 3 decimals for kg, metre and litre.
create table public.inventory (
  product_id    uuid not null references public.products (id) on delete cascade,
  warehouse_id  uuid not null references public.warehouses (id) on delete cascade,
  quantity      numeric(14, 3) not null default 0 check (quantity >= 0),
  reserved      numeric(14, 3) not null default 0 check (reserved >= 0),
  updated_at    timestamptz not null default now(),
  primary key (product_id, warehouse_id),
  constraint reserved_within_stock check (reserved <= quantity)
);
comment on table public.inventory is 'RESERVED (Release 2, Dukaan OS): stock levels.';
create index inventory_warehouse_idx on public.inventory (warehouse_id);

-- Pieces and dozens are whole numbers; stock stays inside the seller's own warehouses.
create function private.inventory_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  p_unit public.stock_unit;
  p_seller uuid;
  w_seller uuid;
begin
  select unit, seller_id into p_unit, p_seller from public.products where id = new.product_id;
  select seller_id into w_seller from public.warehouses where id = new.warehouse_id;
  if p_unit in ('piece', 'dozen') and (new.quantity <> trunc(new.quantity) or new.reserved <> trunc(new.reserved)) then
    raise exception 'WHOLE_UNITS: % stock must be a whole number', p_unit using errcode = 'check_violation';
  end if;
  if w_seller is not null and w_seller <> p_seller then
    raise exception 'WRONG_WAREHOUSE: a seller''s stock can only be in that seller''s warehouses'
      using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger inventory_guard before insert or update on public.inventory
  for each row execute function private.inventory_guard();

-- RLS
alter table public.buyers       enable row level security;
alter table public.buyer_scores enable row level security;
alter table public.suppliers    enable row level security;
alter table public.products     enable row level security;
alter table public.warehouses   enable row level security;
alter table public.inventory    enable row level security;

grant select on public.buyers, public.buyer_scores, public.suppliers to authenticated;
grant select, insert, update, delete on public.suppliers, public.products, public.warehouses, public.inventory to authenticated;

create policy buyers_admin_read on public.buyers for select to authenticated
  using ((select private.is_admin()));
create policy buyer_scores_admin_read on public.buyer_scores for select to authenticated
  using ((select private.is_admin()));
create policy suppliers_admin on public.suppliers for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy products_own on public.products for all to authenticated
  using (seller_id in (select private.my_seller_ids()) or (select private.is_admin()))
  with check (seller_id in (select private.my_seller_ids()) or (select private.is_admin()));

create policy warehouses_own on public.warehouses for all to authenticated
  using (seller_id in (select private.my_seller_ids()) or (select private.is_admin()))
  with check (seller_id in (select private.my_seller_ids()) or (select private.is_admin()));

create policy inventory_own on public.inventory for all to authenticated
  using (
    (select private.is_admin())
    or product_id in (select id from public.products where seller_id in (select private.my_seller_ids()))
  )
  with check (
    (select private.is_admin())
    or (product_id in (select id from public.products where seller_id in (select private.my_seller_ids()))
        and warehouse_id in (select id from public.warehouses where seller_id in (select private.my_seller_ids())))
  );
