-- T-302 slice 1 (ADR 0039): public booking API v1 for sellers' own systems (shops, ERPs; later
-- the Shopify and WooCommerce apps, T-303).
--   * A seller owner makes a key on /seller/api. The key (rx_live_ + 40 random letters/digits) is
--     shown once; only its SHA-256 is stored, with the first 12 characters to recognise it.
--   * POST /api/v1/parcels books a parcel (channel 'api') with the same rules and prices as the
--     seller portal (private.book_parcel_for); an idempotency key makes retries safe.
--   * GET /api/v1/parcels/{awb} returns the state and history of the seller's own parcel.
--   * 60 requests a minute per key; revoked keys stop at once. Webhooks come in slice 2.

create table public.seller_api_keys (
  id            uuid primary key default gen_random_uuid(),
  seller_id     uuid not null references public.sellers (id),
  name          text not null check (char_length(btrim(name)) between 2 and 60),
  prefix        text not null check (prefix ~ '^rx_live_[A-Za-z0-9]{4}$'),
  key_hash      text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  revoked_by    uuid references public.profiles (id)
);
create index seller_api_keys_seller on public.seller_api_keys (seller_id);

create table public.seller_api_usage (
  key_id        uuid not null references public.seller_api_keys (id) on delete cascade,
  window_start  timestamptz not null,
  requests      int not null default 0,
  primary key (key_id, window_start)
);

alter table public.seller_api_keys enable row level security;
alter table public.seller_api_usage enable row level security;
create policy apikey_read on public.seller_api_keys for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin']::public.app_role[])));
-- The hash never leaves the database: grant every column except key_hash.
grant select (id, seller_id, name, prefix, created_by, created_at, last_used_at, revoked_at, revoked_by)
  on public.seller_api_keys to authenticated;

create function private.is_seller_owner(p_seller uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.role_assignments where profile_id = (select auth.uid())
                 and seller_id = p_seller and role = 'seller_owner' and revoked_at is null)
$$;

-- Seller owner: make a key. Returns the full key once; it cannot be shown again.
create function public.create_seller_api_key(p_seller uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); alphabet text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  b bytea; k text := 'rx_live_'; i int; kid uuid;
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if not private.seller_can_book(p_seller) then
    raise exception 'SELLER_NOT_APPROVED' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 60 then
    raise exception 'NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.seller_api_keys where seller_id = p_seller and revoked_at is null) >= 5 then
    raise exception 'TOO_MANY_KEYS' using errcode = 'check_violation';
  end if;
  b := extensions.gen_random_bytes(40);
  for i in 0..39 loop k := k || substr(alphabet, (get_byte(b, i) % 62) + 1, 1); end loop;
  insert into public.seller_api_keys (seller_id, name, prefix, key_hash, created_by)
  values (p_seller, btrim(p_name), left(k, 12), encode(extensions.digest(k, 'sha256'), 'hex'), me)
  returning id into kid;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'api_key.created', 'seller', p_seller::text, jsonb_build_object('key', kid, 'prefix', left(k, 12)));
  return jsonb_build_object('id', kid, 'key', k, 'prefix', left(k, 12));
end $$;

create function public.revoke_seller_api_key(p_key uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r public.seller_api_keys;
begin
  select * into r from public.seller_api_keys where id = p_key for update;
  if not found then return 'not_found'; end if;
  if me is null or not private.is_seller_owner(r.seller_id) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if r.revoked_at is not null then return 'already'; end if;
  update public.seller_api_keys set revoked_at = now(), revoked_by = me where id = p_key;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'api_key.revoked', 'seller', r.seller_id::text, jsonb_build_object('key', p_key));
  return 'ok';
end $$;

-- The seller behind a key, after the rate limit. Raises API_KEY_INVALID or RATE_LIMITED.
create function private.api_seller(p_key text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.seller_api_keys; n int; w timestamptz := date_trunc('minute', now());
begin
  if coalesce(p_key, '') !~ '^rx_live_[A-Za-z0-9]{40}$' then
    raise exception 'API_KEY_INVALID' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.seller_api_keys where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex');
  if not found or r.revoked_at is not null then
    raise exception 'API_KEY_INVALID' using errcode = 'insufficient_privilege';
  end if;
  insert into public.seller_api_usage (key_id, window_start, requests) values (r.id, w, 1)
  on conflict (key_id, window_start) do update set requests = public.seller_api_usage.requests + 1
  returning requests into n;
  if n > 60 then
    raise exception 'RATE_LIMITED' using errcode = 'check_violation';
  end if;
  update public.seller_api_keys set last_used_at = now() where id = r.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  if not private.seller_can_book(r.seller_id) then
    raise exception 'SELLER_NOT_APPROVED' using errcode = 'insufficient_privilege';
  end if;
  return r.seller_id;
end $$;

-- POST /api/v1/parcels. City by id or by name (in the seller's country).
create function public.api_book_parcel(p_key text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid := private.api_seller(p_key); city uuid; res jsonb; cc char(2);
  c text := btrim(coalesce(p_body ->> 'city', ''));
begin
  if jsonb_typeof(p_body) is distinct from 'object' then
    raise exception 'BODY_REQUIRED' using errcode = 'check_violation';
  end if;
  select country_code into cc from public.sellers where id = sid;
  if c ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    city := c::uuid;
  else
    select id into city from public.cities where country_code = cc and lower(name) = lower(c) limit 1;
  end if;
  if city is null then raise exception 'UNKNOWN_CITY' using errcode = 'check_violation'; end if;
  res := private.book_parcel_for(sid, p_body ->> 'receiver_name', p_body ->> 'receiver_phone',
    p_body ->> 'receiver_address', city, (p_body ->> 'weight_grams')::int,
    coalesce((p_body ->> 'cod_amount_minor')::bigint, 0), coalesce((p_body ->> 'declared_value_minor')::bigint, 0),
    p_body ->> 'idempotency_key', p_body ->> 'receiver_email', 'api');
  return jsonb_build_object('awb', res ->> 'awb', 'total_minor', (res ->> 'total_minor')::bigint,
    'repeat', coalesce((res ->> 'repeat')::boolean, false),
    'tracking_url', 'https://raftaarexpress.pk/track?awb=' || (res ->> 'awb'));
end $$;

-- GET /api/v1/parcels/{awb}: the seller's own parcel only.
create function public.api_get_parcel(p_key text, p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid := private.api_seller(p_key); p public.parcels;
begin
  select * into p from public.parcels where awb = upper(btrim(coalesce(p_awb, ''))) and seller_id = sid;
  if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  return jsonb_build_object('awb', p.awb, 'state', p.state, 'service', p.service,
    'cod_amount_minor', p.cod_amount_minor, 'delivery_fee_minor', p.delivery_fee_minor,
    'created_at', p.created_at, 'delivered_at', p.delivered_at,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.occurred_at, 'state', e.to_state,
        'reason', e.reason_code) order by e.occurred_at)
      from public.parcel_events e where e.parcel_id = p.id), '[]'::jsonb));
end $$;

revoke all on function private.is_seller_owner(uuid), private.api_seller(text) from public, anon, authenticated;
revoke all on function public.create_seller_api_key(uuid, text), public.revoke_seller_api_key(uuid) from public, anon;
grant execute on function public.create_seller_api_key(uuid, text), public.revoke_seller_api_key(uuid) to authenticated;
-- The API routes call these without a signed-in user; the key is the credential.
revoke all on function public.api_book_parcel(text, jsonb), public.api_get_parcel(text, text) from public;
grant execute on function public.api_book_parcel(text, jsonb), public.api_get_parcel(text, text) to anon, authenticated;
