-- T-303 Shopify, slice 1 (ADR 0041): a seller connects their Shopify store to Raftaar Express.
--   * The access token Shopify gives after the seller approves is kept per seller; the column is
--     not granted to any app role. Only the shop owner's own server request can read it back
--     (shopify_token), to load orders and send tracking to that same store.
--   * Shopify's privacy webhooks (shop/redact) delete the connection.

create table public.shopify_connections (
  seller_id     uuid primary key references public.sellers (id),
  shop          text not null unique check (shop ~ '^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$'),
  access_token  text not null check (char_length(access_token) between 20 and 200),
  scopes        text not null,
  connected_by  uuid not null references public.profiles (id),
  connected_at  timestamptz not null default now()
);
alter table public.shopify_connections enable row level security;
create policy shopify_read on public.shopify_connections for select to authenticated using (
  seller_id in (select private.my_seller_ids()) or (select private.is_admin()));
grant select (seller_id, shop, scopes, connected_by, connected_at) on public.shopify_connections to authenticated;

create function public.save_shopify_connection(p_seller uuid, p_shop text, p_token text, p_scopes text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.shopify_connections where shop = p_shop and seller_id <> p_seller) then
    raise exception 'SHOP_LINKED_ELSEWHERE' using errcode = 'check_violation';
  end if;
  insert into public.shopify_connections (seller_id, shop, access_token, scopes, connected_by)
  values (p_seller, p_shop, p_token, coalesce(p_scopes, ''), me)
  on conflict (seller_id) do update set shop = excluded.shop, access_token = excluded.access_token,
    scopes = excluded.scopes, connected_by = excluded.connected_by, connected_at = now();
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'shopify.connected', 'seller', p_seller::text, jsonb_build_object('shop', p_shop));
  return 'ok';
end $$;

create function public.disconnect_shopify(p_seller uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  delete from public.shopify_connections where seller_id = p_seller;
  insert into public.audit_log (actor_id, action, entity_type, entity_id) values (me, 'shopify.disconnected', 'seller', p_seller::text);
  return 'ok';
end $$;

-- The token for the caller's own store (owner only), for server-side calls to that store.
create function public.shopify_token(p_seller uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.shopify_connections;
begin
  if not private.is_seller_owner(p_seller) then
    raise exception 'OWNER_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.shopify_connections where seller_id = p_seller;
  if not found then return null; end if;
  return jsonb_build_object('shop', c.shop, 'token', c.access_token);
end $$;

-- Shopify privacy webhook "shop/redact" (48 hours after uninstall): forget the store.
create function public.shopify_shop_redact(p_shop text) returns void
language sql security definer set search_path = '' as $$
  delete from public.shopify_connections where shop = lower(btrim(coalesce(p_shop, '')));
$$;

revoke all on function public.save_shopify_connection(uuid, text, text, text), public.disconnect_shopify(uuid),
  public.shopify_token(uuid) from public, anon;
grant execute on function public.save_shopify_connection(uuid, text, text, text), public.disconnect_shopify(uuid),
  public.shopify_token(uuid) to authenticated;
-- Only the webhook route (signature checked) calls this; it can only delete.
revoke all on function public.shopify_shop_redact(text) from public;
grant execute on function public.shopify_shop_redact(text) to anon, authenticated;
