-- T-303 Shopify slice 1 (ADR 0041): owner-only connection; token never readable as a column;
-- one store per seller; redact forgets it. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_own uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  sa uuid; sb uuid; city uuid; failed boolean; sec text; body text; good text;
begin
  select city_id into city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_own, 'sh-own@example.test'), (u_staff, 'sh-staff@example.test'), (u_other, 'sh-o@example.test');
  insert into public.profiles (id, full_name) values (u_own, 'Ahmed'), (u_staff, 'Bilal'), (u_other, 'Sana') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Shop A', 'active', 'approved', city) returning id into sa;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Shop B', 'active', 'approved', city) returning id into sb;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_own, 'seller_owner', sa), (u_staff, 'seller_staff', sa), (u_other, 'seller_owner', sb);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.save_shopify_connection(sa, 'shop-a.myshopify.com', 'shpat_fake_token_for_tests_000', 'read_orders');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'staff cannot connect';

  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  assert public.save_shopify_connection(sa, 'shop-a.myshopify.com', 'shpat_fake_token_for_tests_000', 'read_orders') = 'ok', 'owner connects';
  failed := false;
  begin perform access_token from public.shopify_connections; exception when insufficient_privilege then failed := true; end;
  assert failed, 'token column not readable';
  assert public.shopify_token(sa) ->> 'shop' = 'shop-a.myshopify.com', 'owner server call gets its own token';

  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.shopify_token(sa); exception when insufficient_privilege then failed := true; end;
  assert failed, 'another seller cannot get the token';
  failed := false;
  begin perform public.save_shopify_connection(sb, 'shop-a.myshopify.com', 'shpat_fake_token_for_tests_111', 'read_orders');
  exception when check_violation then failed := true; end;
  assert failed, 'one store, one seller';

  -- T-204: redact needs Shopify's signature over the raw body, and the body must name the shop.
  execute 'reset role';
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'shopify_client_secret';
  if sec is null then
    sec := 'test-shopify-secret-000';
    perform private.set_shopify_client_secret(sec);
  end if;
  body := '{"shop_id":1,"shop_domain":"shop-a.myshopify.com"}';
  good := encode(extensions.hmac(convert_to(body, 'UTF8'), convert_to(sec, 'UTF8'), 'sha256'), 'base64');
  execute 'set local role anon';
  assert public.shopify_shop_redact('shop-a.myshopify.com', null, null) = 'BAD_SIGNATURE', 'no signature, no delete';
  assert public.shopify_shop_redact('shop-a.myshopify.com', body, 'AAAA' || good) = 'BAD_SIGNATURE', 'wrong signature refused';
  assert public.shopify_shop_redact('shop-b.myshopify.com', body, good) = 'SHOP_MISMATCH', 'signed body for another shop refused';
  execute 'reset role';
  assert exists (select 1 from public.shopify_connections where shop = 'shop-a.myshopify.com'), 'still connected after bad calls';
  execute 'set local role anon';
  assert public.shopify_shop_redact('shop-a.myshopify.com', body, good) = 'ok', 'signed redact accepted';
  execute 'reset role';
  assert not exists (select 1 from public.shopify_connections where shop = 'shop-a.myshopify.com'), 'redact forgets';

  raise exception 'ALL_TESTS_PASSED';
end $$;
