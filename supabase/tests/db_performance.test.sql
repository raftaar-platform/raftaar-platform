-- T-550 database performance fixes: same rows visible, same writes allowed after splitting the
-- FOR ALL write policies and merging duplicate SELECT policies. Always rolls back;
-- success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_adm uuid := gen_random_uuid(); u_fin uuid := gen_random_uuid(); u_sel uuid := gen_random_uuid();
  s_a uuid; v_draft uuid; r_draft uuid; n int; failed boolean;
begin
  -- 1. catalogue: every foreign key in public/private has an index starting with its columns
  select count(*) into n
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace ns on ns.oid = t.relnamespace
  where c.contype = 'f' and ns.nspname in ('public', 'private') and t.relkind = 'r'
    and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
                    and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey);
  assert n = 0, format('%s foreign keys without an index', n);

  -- 2. catalogue: one permissive policy that applies to SELECT for authenticated on each table
  select count(*) into n from (
    select tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('job_offers', 'seller_pickups', 'pricing_rule_sets', 'pricing_rates', 'tax_rules')
      and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
      and ('authenticated' = any (roles) or 'public' = any (roles))
    group by tablename having count(*) > 1
  ) x;
  assert n = 0, 'a table still has two permissive SELECT policies';
  select count(*) into n from pg_policies
  where schemaname = 'public' and tablename in ('pricing_rule_sets', 'pricing_rates', 'tax_rules')
    and cmd in ('INSERT', 'UPDATE', 'DELETE');
  assert n = 9, format('expected 9 write policies, found %s', n);

  -- 3. behaviour: who reads and writes pricing and tax is unchanged
  insert into auth.users (id, email)
  select u, 'perf' || i || '@example.test' from unnest(array[u_adm, u_fin, u_sel]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Perf Person ' || i from unnest(array[u_adm, u_fin, u_sel]) with ordinality t(u, i);
  insert into public.sellers (business_name, status) values ('Perf Shop', 'pending') returning id into s_a;
  insert into public.role_assignments (profile_id, role) values (u_adm, 'admin'), (u_fin, 'finance');
  insert into public.role_assignments (profile_id, role, seller_id) values (u_sel, 'seller_owner', s_a);

  execute 'set local role authenticated';

  -- admin drafts a rule set with a rate, sees both, can change the rate
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 9550, 'Perf draft', u_adm) returning id into v_draft;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, cod_fee_bps, cod_fee_min_minor)
  values (v_draft, 'intra_city', 0, 500, 20000, 100, 3000) returning id into r_draft;
  select count(*) into n from public.pricing_rates where id = r_draft;
  assert n = 1, 'admin sees the draft rate';
  update public.pricing_rates set base_minor = 21000 where id = r_draft;
  get diagnostics n = row_count;
  assert n = 1, 'admin can change a draft rate';
  failed := false;
  begin
    insert into public.pricing_rule_sets (country_code, version, name, created_by, status)
    values ('PK', 9551, 'Not a draft', u_adm, 'ACTIVE');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'admin can only create DRAFT rule sets';
  failed := false;
  begin
    insert into public.tax_rules (country_code, name, rate_bps, effective_from, source_url)
    values ('PK', 'Admin tax', 100, current_date, 'https://example.test/a');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'admins (not finance) cannot write tax rules';

  -- finance sees the draft rule set (read policy) and writes tax rules, but not rates
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pricing_rule_sets where id = v_draft;
  assert n = 1, 'finance sees draft rule sets';
  insert into public.tax_rules (country_code, name, rate_bps, effective_from, source_url)
  values ('PK', 'Finance tax', 100, current_date, 'https://example.test/f');
  update public.pricing_rates set base_minor = 1 where id = r_draft;
  get diagnostics n = row_count;
  assert n = 0, 'finance cannot change rates';

  -- seller sees neither the draft set nor its rate, cannot write, still reads tax rules
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.pricing_rule_sets where id = v_draft;
  assert n = 0, 'seller does not see draft rule sets';
  select count(*) into n from public.pricing_rates where id = r_draft;
  assert n = 0, 'seller does not see draft rates';
  select count(*) into n from public.tax_rules where name = 'Finance tax';
  assert n = 1, 'everyone signed in reads tax rules';
  failed := false;
  begin
    insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, cod_fee_bps, cod_fee_min_minor)
    values (v_draft, 'intra_city', 500, 1000, 1, 100, 3000);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot add rates';
  delete from public.tax_rules where name = 'Finance tax';
  get diagnostics n = row_count;
  assert n = 0, 'sellers cannot delete tax rules';

  -- job_offers and seller_pickups reads are covered by pickup_dispatch, seller_pickups,
  -- rider_pickup_runs and rider_pickup_offline tests, which run against the merged policies.
  raise exception 'ALL_TESTS_PASSED';
end $$;
