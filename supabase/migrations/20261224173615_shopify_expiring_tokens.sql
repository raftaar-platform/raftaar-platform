-- T-544 (ADR 0041, App Store readiness): Shopify expiring offline access tokens.
--   * Shopify now requires expiring offline tokens (1 hour) with a rotating refresh token
--     (90 days). We keep the refresh token and both expiry times next to the access token.
--   * Like access_token, the new columns are not granted to any app role (the select grant on
--     this table lists columns), so only the owner's own server request sees them through
--     shopify_token().
--   * save_shopify_tokens() stores a refreshed pair only if the access token it replaces is still
--     the current one, so two refreshes at once cannot overwrite a newer pair with an older one.

alter table public.shopify_connections
  add column refresh_token      text check (refresh_token is null or char_length(refresh_token) between 20 and 300),
  add column token_expires_at   timestamptz,
  add column refresh_expires_at timestamptz;

drop function public.save_shopify_connection(uuid, text, text, text);
create function public.save_shopify_connection(
  p_seller uuid, p_shop text, p_token text, p_scopes text,
  p_refresh text default null, p_expires_in integer default null, p_refresh_expires_in integer default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.shopify_connections where shop = p_shop and seller_id <> p_seller) then
    raise exception 'SHOP_LINKED_ELSEWHERE' using errcode = 'check_violation';
  end if;
  insert into public.shopify_connections (seller_id, shop, access_token, scopes, connected_by,
    refresh_token, token_expires_at, refresh_expires_at)
  values (p_seller, p_shop, p_token, coalesce(p_scopes, ''), me, p_refresh,
    case when p_expires_in > 0 then now() + make_interval(secs => p_expires_in) end,
    case when p_refresh_expires_in > 0 then now() + make_interval(secs => p_refresh_expires_in) end)
  on conflict (seller_id) do update set shop = excluded.shop, access_token = excluded.access_token,
    scopes = excluded.scopes, connected_by = excluded.connected_by, connected_at = now(),
    refresh_token = excluded.refresh_token, token_expires_at = excluded.token_expires_at,
    refresh_expires_at = excluded.refresh_expires_at;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'shopify.connected', 'seller', p_seller::text, jsonb_build_object('shop', p_shop));
  return 'ok';
end $$;

-- The caller's own store tokens (owner only), for server-side calls and refresh.
create or replace function public.shopify_token(p_seller uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.shopify_connections;
begin
  if not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.shopify_connections where seller_id = p_seller;
  if not found then return null; end if;
  return jsonb_build_object('shop', c.shop, 'token', c.access_token, 'refresh', c.refresh_token,
    'expires_at', c.token_expires_at, 'refresh_expires_at', c.refresh_expires_at);
end $$;

-- Store a refreshed (or migrated) token pair. 'stale' when another request already replaced
-- p_old_token; the caller then simply uses the token it got for this one request.
create function public.save_shopify_tokens(
  p_seller uuid, p_old_token text, p_token text, p_refresh text,
  p_expires_in integer, p_refresh_expires_in integer
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  update public.shopify_connections set access_token = p_token, refresh_token = p_refresh,
    token_expires_at = case when p_expires_in > 0 then now() + make_interval(secs => p_expires_in) end,
    refresh_expires_at = case when p_refresh_expires_in > 0 then now() + make_interval(secs => p_refresh_expires_in) end
  where seller_id = p_seller and access_token = p_old_token;
  return case when found then 'ok' else 'stale' end;
end $$;

revoke all on function public.save_shopify_connection(uuid, text, text, text, text, integer, integer),
  public.save_shopify_tokens(uuid, text, text, text, integer, integer) from public, anon;
grant execute on function public.save_shopify_connection(uuid, text, text, text, text, integer, integer),
  public.save_shopify_tokens(uuid, text, text, text, integer, integer) to authenticated;
