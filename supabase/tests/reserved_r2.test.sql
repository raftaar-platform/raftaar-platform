-- T-026 reserved Release 2 tables. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  s_a uuid; s_b uuid; isb uuid; isb_city uuid; w_a uuid; w_b uuid; rice uuid; suit uuid; n int; failed boolean;
begin
  -- reserved: nothing in them yet
  select (select count(*) from public.buyers) + (select count(*) from public.buyer_scores)
       + (select count(*) from public.suppliers) + (select count(*) from public.products)
       + (select count(*) from public.warehouses) + (select count(*) from public.inventory) into n;
  assert n = 0, 'reserved tables start empty';
  assert not has_table_privilege('anon', 'public.buyers', 'select'), 'anon cannot read buyers';
  assert not has_table_privilege('anon', 'public.products', 'select'), 'anon cannot read products';

  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'r2' || i || '@example.test' from unnest(array[u_a, u_b, u_adm]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'R2 Person ' || i from unnest(array[u_a, u_b, u_adm]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Shop A', 'active') returning id into s_a;
  insert into public.sellers (business_name, status) values ('Shop B', 'active') returning id into s_b;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_a, 'seller_owner', s_a), (u_b, 'seller_owner', s_b);
  insert into public.role_assignments (profile_id, role) values (u_adm, 'admin');
  insert into public.buyers (country_code, phone, name) values ('PK', '+923001234567', 'Ahmed');

  failed := false;
  begin insert into public.warehouses (seller_id, node_id, name, city_id) values (s_a, isb, 'Both', isb_city);
  exception when check_violation then failed := true; end;
  assert failed, 'a warehouse belongs to a seller or a node, not both';

  execute 'set local role authenticated';

  -- seller A builds a small catalogue sold by weight and by piece
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.warehouses (seller_id, name, city_id) values (s_a, 'Shop A store room', isb_city) returning id into w_a;
  insert into public.products (seller_id, sku, name, unit, unit_price_minor)
  values (s_a, 'RICE-5', 'Basmati rice', 'kg', 32000) returning id into rice;
  insert into public.products (seller_id, sku, name, unit, attributes, unit_price_minor)
  values (s_a, 'LAWN-RED-M', 'Lawn suit', 'piece', '{"colour": "red", "size": "M"}', 450000) returning id into suit;
  insert into public.inventory (product_id, warehouse_id, quantity, reserved) values (rice, w_a, 12.5, 2.25);
  insert into public.inventory (product_id, warehouse_id, quantity) values (suit, w_a, 8);

  failed := false;
  begin update public.inventory set quantity = 2.5 where product_id = suit; exception when check_violation then failed := true; end;
  assert failed, 'pieces must be whole numbers';
  failed := false;
  begin update public.inventory set reserved = 20 where product_id = rice; exception when check_violation then failed := true; end;
  assert failed, 'cannot reserve more than in stock';
  failed := false;
  begin update public.inventory set quantity = -1, reserved = 0 where product_id = rice; exception when check_violation then failed := true; end;
  assert failed, 'stock cannot go negative';
  failed := false;
  begin insert into public.products (seller_id, sku, name, unit_price_minor) values (s_a, 'RICE-5', 'Duplicate', 100);
  exception when unique_violation then failed := true; end;
  assert failed, 'SKU unique within a seller';
  failed := false;
  begin insert into public.products (seller_id, sku, name, attributes, unit_price_minor) values (s_a, 'BAD-1', 'Bad attrs', '[]', 100);
  exception when check_violation then failed := true; end;
  assert failed, 'attributes must be an object';

  select count(*) into n from public.buyers;
  assert n = 0, 'sellers cannot see buyer records';
  failed := false;
  begin insert into public.suppliers (country_code, business_name, kind) values ('PK', 'Mill', 'manufacturer');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot create suppliers';

  -- seller B is isolated from A
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.products;
  assert n = 0, 'seller B cannot see A''s catalogue';
  select count(*) into n from public.inventory;
  assert n = 0, 'seller B cannot see A''s stock';
  failed := false;
  begin insert into public.products (seller_id, sku, name, unit_price_minor) values (s_a, 'HACK-1', 'Planted', 1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller B cannot add products to A';
  insert into public.products (seller_id, sku, name, unit_price_minor) values (s_b, 'RICE-5', 'Same SKU, other shop', 30000);
  insert into public.warehouses (seller_id, name, city_id) values (s_b, 'Shop B', isb_city) returning id into w_b;
  failed := false;
  begin insert into public.inventory (product_id, warehouse_id, quantity) values (rice, w_b, 1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller B cannot stock A''s product';

  -- seller A cannot place stock in B's warehouse (RLS); the trigger also blocks it for admins
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin insert into public.inventory (product_id, warehouse_id, quantity) values (rice, w_b, 1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller A cannot use B''s warehouse';
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin insert into public.inventory (product_id, warehouse_id, quantity) values (rice, w_b, 1);
  exception when check_violation then failed := true; end;
  assert failed, 'even an admin cannot mix sellers'' stock';
  select count(*) into n from public.buyers;
  assert n = 1, 'admins can read buyers';
  insert into public.suppliers (country_code, business_name, kind, city_id) values ('PK', 'Test Mill', 'manufacturer', isb_city);

  raise exception 'ALL_TESTS_PASSED';
end $$;
