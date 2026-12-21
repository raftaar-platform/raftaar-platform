-- T-145: copy, edit, preview, activate by a second admin, roll back. Always rolls back;
-- success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); fin uuid := gen_random_uuid();
  v2 uuid; v3 uuid; v4 uuid; rate uuid; isb uuid; r jsonb; failed boolean; v_res text;
begin
  insert into auth.users (id, email) values (a1, 'pa1@example.test'), (a2, 'pa2@example.test'), (fin, 'pa3@example.test');
  insert into public.profiles (id, full_name) values (a1, 'Price A'), (a2, 'Price B'), (fin, 'Price F') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin'), (fin, 'finance');
  select id into isb from public.cities where name = 'Islamabad';
  -- Work on a fresh draft copy of the v2 rates, so the test also runs on the live database
  -- where v2 is already active (everything here is rolled back).
  select id into rate from public.pricing_rule_sets where country_code = 'PK' and version = 2;
  insert into public.pricing_rule_sets (country_code, version, name) values ('PK', 902, 'Test copy of v2') returning id into v2;
  insert into public.pricing_rates
  select (jsonb_populate_record(null::public.pricing_rates,
           to_jsonb(src_rate) || jsonb_build_object('id', gen_random_uuid(), 'rule_set_id', v2))).*
  from public.pricing_rates src_rate where src_rate.rule_set_id = rate;
  rate := null;
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  delete from public.pricing_rates where rule_set_id in (select id from public.pricing_rule_sets where country_code = 'PK' and status = 'DRAFT' and id <> v2);
  delete from public.pricing_rule_sets where country_code = 'PK' and status = 'DRAFT' and id <> v2;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  -- A. no future start dates; v2 goes live
  failed := false;
  begin perform public.activate_rule_set(v2, now() + interval '2 days');
  exception when check_violation then failed := sqlerrm = 'FUTURE_START_NOT_SUPPORTED'; end;
  assert failed, 'A: future start refused';
  perform public.activate_rule_set(v2);

  -- B. copy v2 into a draft, edit a row; finance cannot edit; the editor cannot activate
  v3 := public.clone_rule_set(v2, 'Winter rates', 'Test change');
  failed := false;
  begin perform public.clone_rule_set(v2, 'Another', null); exception when check_violation then failed := sqlerrm = 'DRAFT_EXISTS'; end;
  assert failed, 'B: one draft at a time';
  assert (select count(*) from public.pricing_rates where rule_set_id = v3) = (select count(*) from public.pricing_rates where rule_set_id = v2), 'B: all rows copied';
  select id into rate from public.pricing_rates where rule_set_id = v3 and tier = 'walk_in' and service = 'intra_city' and weight_from_g = 0;
  assert public.update_draft_rate(rate, -1, 0, 100, 5000) = 'base', 'B: bad base';
  assert public.update_draft_rate(rate, 20000, 0, 100, 5000) = 'ok', 'B: edited';
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.update_draft_rate(rate, 1, 0, 100, 5000); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: finance cannot edit';
  r := public.preview_rule_set(v3);
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'tier' = 'walk_in' and e ->> 'service' = 'intra_city'
                 and (e ->> 'weight_g')::int = 500 and (e ->> 'price_minor')::bigint = 20000 and (e ->> 'live_minor')::bigint = 13500),
    'B: preview shows new against live ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.activate_rule_set(v3); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: maker cannot activate';

  -- C. a different admin activates; then a rollback draft of v2 is activated by the other admin
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(v3);
  assert (public.quote_price('intra_city', isb, isb, 500, 0, 0) ->> 'delivery_fee_minor')::bigint = 20000, 'C: new price live';
  assert public.update_draft_rate(rate, 1, 0, 100, 5000) = 'not_draft', 'C: live list frozen';
  v4 := public.clone_rule_set(v2, 'Roll back to v2', 'Winter rates too high');
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(v4);
  assert (public.quote_price('intra_city', isb, isb, 500, 0, 0) ->> 'delivery_fee_minor')::bigint = 13500, 'C: rolled back';

  -- D. a draft can be deleted; a live one cannot
  v3 := public.clone_rule_set(v4, 'Scratch', null);
  assert public.delete_draft_rule_set(v4) = 'not_draft', 'D: live kept';
  assert public.delete_draft_rule_set(v3) = 'ok', 'D: draft deleted';

  execute 'reset role';
  assert exists (select 1 from public.audit_log where action = 'pricing_rollback_drafted' and actor_id = a2), 'E: rollback audited';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
