-- T-204 security self-review, 24 Dec 2026 (docs/security/self-review-2026-12-24.md).
--
-- 1. HIGH: public.shopify_shop_redact(text) could be called by anyone holding the public key,
--    so anyone could disconnect any seller's Shopify store. It now checks Shopify's signature
--    itself: the raw webhook body must carry a valid HMAC made with the app secret (kept in
--    Vault as 'shopify_client_secret', written by the migrate workflow), and the body must name
--    the same shop. Without the Vault secret it deletes nothing (fails closed).
-- 2. MEDIUM: seller webhook URLs could point at wildcard-DNS names that resolve to any IP
--    (nip.io, sslip.io and similar), reaching internal addresses. Those hosts are now refused.

-- 1a. Vault secret setter, for the migrate workflow only (runs as the database owner).
create function private.set_shopify_client_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if coalesce(p_secret, '') = '' then return; end if;
  select id into v from vault.secrets where name = 'shopify_client_secret';
  if v is null then
    perform vault.create_secret(p_secret, 'shopify_client_secret', 'Shopify app client secret (webhook HMAC)');
  else
    perform vault.update_secret(v, p_secret);
  end if;
end $$;
revoke all on function private.set_shopify_client_secret(text) from public, anon, authenticated;

-- 1b. Signature-checked redact.
drop function public.shopify_shop_redact(text);
create function public.shopify_shop_redact(p_shop text, p_body text, p_hmac text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  sec text;
  v_shop text := lower(btrim(coalesce(p_shop, '')));
  j jsonb;
begin
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'shopify_client_secret';
  if coalesce(sec, '') = '' then return 'NOT_CONFIGURED'; end if;
  if coalesce(p_body, '') = '' or char_length(p_body) > 100000 or coalesce(p_hmac, '') = '' then
    return 'BAD_SIGNATURE';
  end if;
  if encode(extensions.hmac(convert_to(p_body, 'UTF8'), convert_to(sec, 'UTF8'), 'sha256'), 'base64')
     <> btrim(p_hmac) then
    return 'BAD_SIGNATURE';
  end if;
  begin j := p_body::jsonb; exception when others then return 'BAD_BODY'; end;
  if v_shop = '' or v_shop not in (lower(coalesce(j ->> 'shop_domain', '')), lower(coalesce(j ->> 'myshopify_domain', ''))) then
    return 'SHOP_MISMATCH';
  end if;
  delete from public.shopify_connections where shop = v_shop;
  return 'ok';
end $$;
revoke all on function public.shopify_shop_redact(text, text, text) from public;
grant execute on function public.shopify_shop_redact(text, text, text) to anon, authenticated;

-- 2. Webhook URLs: also refuse wildcard-DNS services that map names to any IP address.
create or replace function private.webhook_url_ok(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_url, '') ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:443)?(/[A-Za-z0-9._~/?&=%-]*)?$'
     and lower(coalesce(p_url, '')) !~ '^https://([^/]*\.)?(localhost|local|internal|lan|home|corp|supabase\.co)(/|:|$)'
     and lower(coalesce(p_url, '')) !~ '^https://([^/]*\.)?(nip\.io|sslip\.io|xip\.io|traefik\.me|localtest\.me|lvh\.me|vcap\.me|lacolhost\.com|localhost\.run|1u\.ms)(/|:|$)'
     and coalesce(p_url, '') !~ '^https://[0-9.]+(/|:|$)'
$$;
