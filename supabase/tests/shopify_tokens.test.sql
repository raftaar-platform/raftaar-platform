-- T-544: expiring Shopify tokens. Refresh token and expiry never readable as columns; owner's
-- server call gets them; a refreshed pair replaces only the current token. Rolls back;
-- success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_own uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  sa uuid; sb uuid; city uuid; failed boolean; t jsonb;
begin
  select city_id into city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_own, 'tk-own@example.test'), (u_other, 'tk-o@example.test');
  insert into public.profiles (id, full_name) values (u_own, 'Ahmed'), (u_other, 'Sana') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Shop T', 'active', 'approved', city) returning id into sa;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id) values ('Shop U', 'active', 'approved', city) returning id into sb;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_own, 'seller_owner', sa), (u_other, 'seller_owner', sb);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  -- Old-style call (no refresh) still works.
  assert public.save_shopify_connection(sa, 'shop-t.myshopify.com', 'shpat_fake_token_for_tests_000', 'read_orders') = 'ok', 'connect without refresh';
  t := public.shopify_token(sa);
  assert t ->> 'refresh' is null and t ->> 'expires_at' is null, 'non-expiring token has no expiry';

  assert public.save_shopify_connection(sa, 'shop-t.myshopify.com', 'shpat_fake_token_for_tests_111', 'read_orders',
    'shprt_fake_refresh_for_tests_111', 3600, 7776000) = 'ok', 'connect with expiring token';
  t := public.shopify_token(sa);
  assert t ->> 'refresh' = 'shprt_fake_refresh_for_tests_111', 'owner server call gets refresh token';
  assert (t ->> 'expires_at')::timestamptz between now() + interval '59 minutes' and now() + interval '61 minutes', 'access expiry about 1 hour';
  assert (t ->> 'refresh_expires_at')::timestamptz > now() + interval '89 days', 'refresh expiry about 90 days';

  failed := false;
  begin perform refresh_token from public.shopify_connections; exception when insufficient_privilege then failed := true; end;
  assert failed, 'refresh column not readable';
  failed := false;
  begin perform token_expires_at from public.shopify_connections; exception when insufficient_privilege then failed := true; end;
  assert failed, 'expiry column not readable';

  assert public.save_shopify_tokens(sa, 'shpat_not_the_current_token_000', 'shpat_fake_token_for_tests_222',
    'shprt_fake_refresh_for_tests_222', 3600, 7000000) = 'stale', 'older pair cannot overwrite';
  assert public.save_shopify_tokens(sa, 'shpat_fake_token_for_tests_111', 'shpat_fake_token_for_tests_222',
    'shprt_fake_refresh_for_tests_222', 3600, 7000000) = 'ok', 'refreshed pair saved';
  assert public.shopify_token(sa) ->> 'token' = 'shpat_fake_token_for_tests_222', 'new token in use';

  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.save_shopify_tokens(sa, 'shpat_fake_token_for_tests_222', 'shpat_fake_token_for_tests_333',
    'shprt_fake_refresh_for_tests_333', 3600, 7000000);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'another seller cannot replace tokens';

  execute 'set local role anon';
  failed := false;
  begin perform public.save_shopify_tokens(sa, 'x', 'y', 'z', 1, 1); exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot call';

  raise exception 'ALL_TESTS_PASSED';
end $$;
