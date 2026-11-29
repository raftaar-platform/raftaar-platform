-- T-020: people, roles per node, sellers and riders.
-- Sensitive numbers (CNIC, bank accounts) are never stored in plain text here:
-- only the last 4 digits plus a reference to an encrypted Vault secret or a hash
-- computed by an Edge Function with a server-side pepper.

create type public.account_status as enum ('pending', 'active', 'suspended', 'deactivated');

create type public.app_role as enum (
  'super_admin',
  'admin',
  'finance',
  'hub_manager',
  'hub_staff',
  'counter_agent',
  'rider',
  'community_carrier',
  'seller_owner',
  'seller_staff'
);

create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null check (length(trim(full_name)) between 2 and 120),
  email            text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  country_code     char(2) not null default 'PK' references public.countries (code),
  preferred_locale text not null default 'ur' check (preferred_locale in ('en', 'ur', 'ar', 'bn', 'ms')),
  status           public.account_status not null default 'pending',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index profiles_phone_key on public.profiles (phone) where phone is not null;

create table public.identity_documents (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('cnic', 'passport', 'iqama', 'emirates_id', 'nid', 'mykad')),
  number_last4 text not null check (number_last4 ~ '^[0-9A-Z]{4}$'),
  number_hash  text not null,          -- HMAC-SHA256 with server-side pepper (Edge Function)
  file_path    text,                   -- private storage object, never a public URL
  verified_at  timestamptz,
  verified_by  uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  unique (kind, number_hash)
);
create index identity_documents_profile_idx on public.identity_documents (profile_id);

create type public.seller_status as enum ('pending', 'active', 'suspended', 'closed');

create table public.sellers (
  id                 uuid primary key default gen_random_uuid(),
  business_name      text not null check (length(trim(business_name)) between 2 and 160),
  country_code       char(2) not null default 'PK' references public.countries (code),
  pickup_city_id     uuid references public.cities (id),
  status             public.seller_status not null default 'pending',
  local_hold_opt_in  boolean not null default false,  -- 7-day local return hold (seller choice)
  approved_at        timestamptz,
  approved_by        uuid references public.profiles (id),
  created_at         timestamptz not null default now()
);

create type public.payout_method as enum ('bank_transfer', 'raast', 'jazzcash', 'easypaisa');

create table public.seller_payout_accounts (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references public.sellers (id) on delete restrict,
  method           public.payout_method not null,
  account_title    text not null,
  bank_name        text,
  account_last4    text not null check (account_last4 ~ '^[0-9A-Z]{4}$'),
  vault_secret_id  uuid not null,       -- full account / IBAN lives in vault.secrets
  is_default       boolean not null default false,
  verified_at      timestamptz,
  created_at       timestamptz not null default now()
);
create unique index seller_payout_accounts_default_key
  on public.seller_payout_accounts (seller_id) where is_default;

create table public.role_assignments (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  role        public.app_role not null,
  node_id     uuid references public.nodes (id) on delete restrict,
  seller_id   uuid references public.sellers (id) on delete restrict,
  granted_by  uuid references public.profiles (id),
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  constraint role_scope check (
    case
      when role in ('super_admin', 'admin', 'finance') then node_id is null and seller_id is null
      when role in ('seller_owner', 'seller_staff') then seller_id is not null and node_id is null
      else node_id is not null and seller_id is null
    end
  )
);
create unique index role_assignments_active_key
  on public.role_assignments (profile_id, role, coalesce(node_id, seller_id))
  where revoked_at is null;
create index role_assignments_profile_idx on public.role_assignments (profile_id) where revoked_at is null;

create type public.rider_kind as enum ('employee', 'gig', 'community_carrier');

create table public.riders (
  profile_id    uuid primary key references public.profiles (id) on delete restrict,
  home_node_id  uuid not null references public.nodes (id) on delete restrict,
  kind          public.rider_kind not null,
  vehicle       text not null default 'motorcycle'
                check (vehicle in ('motorcycle', 'bicycle', 'car', 'van', 'public_transport', 'on_foot')),
  active        boolean not null default false,
  created_at    timestamptz not null default now()
);
create index riders_home_node_idx on public.riders (home_node_id);

-- keep updated_at honest
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies. SECURITY DEFINER so policies can read
-- role_assignments without granting users direct access to it.
-- ---------------------------------------------------------------------------

create function private.has_any_role(roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid())
      and ra.revoked_at is null
      and ra.role = any (roles)
  );
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['super_admin', 'admin']::public.app_role[]);
$$;

-- Nodes the caller works at, including outlets under a hub they manage.
create function private.my_node_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ra.node_id from public.role_assignments ra
  where ra.profile_id = (select auth.uid()) and ra.revoked_at is null and ra.node_id is not null
  union
  select n.id from public.nodes n
  join public.role_assignments ra on ra.node_id = n.parent_node_id
  where ra.profile_id = (select auth.uid()) and ra.revoked_at is null
    and ra.role = 'hub_manager';
$$;

create function private.my_seller_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ra.seller_id from public.role_assignments ra
  where ra.profile_id = (select auth.uid()) and ra.revoked_at is null and ra.seller_id is not null;
$$;

revoke all on function private.has_any_role(public.app_role[]), private.is_admin(),
  private.my_node_ids(), private.my_seller_ids() from public, anon;
grant execute on function private.has_any_role(public.app_role[]), private.is_admin(),
  private.my_node_ids(), private.my_seller_ids() to authenticated;
