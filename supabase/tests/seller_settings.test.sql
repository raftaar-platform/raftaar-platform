-- T-108 seller settings tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  owner_u uuid := gen_random_uuid(); draft_u uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  isb uuid; s_ok uuid; s_draft uuid; j jsonb; failed boolean; msg text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email)
  select u, 'settings' || i || '@example.test' from unnest(array[owner_u, draft_u, stranger]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Settings Person ' || i from unnest(array[owner_u, draft_u, stranger]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone, pickup_address)
  values ('Settings Shop', 'active', 'approved', 'B', isb, '+923000000001', 'Shop 1, Sample Market') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Draft Shop', 'pending', 'draft', isb, '+923000000002', 'Shop 2, Sample Market') returning id into s_draft;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (owner_u, 'seller_owner', s_ok), (draft_u, 'seller_owner', s_draft);
  execute 'set local role authenticated';

  -- 1. the owner sees the settings, with the tier's COD limit and no account number
  perform set_config('request.jwt.claims', json_build_object('sub', owner_u, 'role', 'authenticated')::text, true);
  j := public.my_seller_settings();
  assert j ->> 'business_name' = 'Settings Shop' and j ->> 'city' = 'Islamabad', 'settings read: ' || j::text;
  assert (j ->> 'cod_limit_minor')::bigint = 2000000, 'tier B limit';
  assert j -> 'payout' = 'null'::jsonb or j ->> 'payout' is null, 'no payout account yet';
  assert j::text !~ 'vault', 'no vault reference leaves the database';

  -- 2. address and phone change, audited, phone change flagged for the team
  perform public.update_pickup_details('  Shop 9, New Market, F-10  ', '+923001112223');
  j := public.my_seller_settings();
  assert j ->> 'pickup_address' = 'Shop 9, New Market, F-10' and j ->> 'phone' = '+923001112223', 'saved and trimmed';
  execute 'reset role';
  assert (select 'phone_changed' = any (kyc_flags) from public.sellers where id = s_ok), 'phone change flagged';
  assert (select count(*) from public.audit_log where entity_id = s_ok::text and action = 'seller.pickup_details') = 1, 'audited';
  execute 'set local role authenticated';

  -- 3. bad input refused
  failed := false;
  begin perform public.update_pickup_details('Shop 9, New Market', '12345');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'BAD_PHONE', 'bad phone refused';
  failed := false;
  begin perform public.update_pickup_details('x', '+923001112223');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'BAD_ADDRESS', 'short address refused';

  -- 4. a seller still in review uses onboarding instead
  perform set_config('request.jwt.claims', json_build_object('sub', draft_u, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.update_pickup_details('Shop 5, Other Market', '+923001112224');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'NOT_APPROVED', 'draft seller refused';

  -- 5. someone with no seller gets nothing
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  assert public.my_seller_settings() is null, 'stranger sees nothing';
  failed := false;
  begin perform public.update_pickup_details('Shop 5, Other Market', '+923001112224');
  exception when no_data_found then failed := true; end;
  assert failed, 'stranger refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
