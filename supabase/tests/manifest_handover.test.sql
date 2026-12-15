-- T-133 conductor handover tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_isb uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; mux uuid; corr uuid; m public.manifests%rowtype; m2 public.manifests%rowtype;
  res jsonb; tok text; v_code text; v_view jsonb; r text; failed boolean; i int;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into mux from public.nodes where code = 'MUX-HUB-01';
  select id into corr from public.corridors where origin_node_id = isb and destination_node_id = mux;
  assert corr is not null, 'seeded corridor exists';

  insert into auth.users (id, email) values (u_isb, 'isb-h@example.test'), (u_out, 'out-h@example.test');
  insert into public.profiles (id, full_name) values (u_isb, 'ISB Staff'), (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values (u_isb, 'hub_staff', isb);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated')::text, true);
  select * into m from public.create_manifest(corr, 'LES 1234', 'Driver One', '+923001234567');
  select * into m2 from public.create_manifest(corr, 'LES 9999', null, null);

  res := public.issue_manifest_handover(m.id);
  tok := res ->> 'token';
  v_code := res ->> 'code';
  assert length(tok) >= 20 and v_code ~ '^[0-9]{6}$', 'link and 6-digit code issued';
  assert not exists (select 1 from public.manifest_handovers where token_hash = tok or code_hash = v_code),
    'only hashes are stored';

  -- outsider cannot issue a link
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.issue_manifest_handover(m.id); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only origin staff issue the link';

  -- the conductor, signed out
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_view := public.partner_manifest_view(tok);
  assert v_view ->> 'manifest' = m.code and v_view ->> 'vehicle' = 'LES 1234', 'link shows the manifest';
  assert v_view ? 'crates' and not (v_view::text ilike '%receiver%' or v_view::text ilike '%cod_amount%'), 'no personal data';
  assert public.partner_manifest_view('not-a-real-token-at-all-xyz') is null, 'unknown link shows nothing';

  r := public.partner_confirm_handover(tok, '000000', 'Conductor A', null);
  if v_code = '000000' then r := 'wrong_code'; end if;
  assert r = 'wrong_code', 'wrong code refused';
  assert public.partner_confirm_handover(tok, v_code, 'A', null) = 'name', 'name is required';
  assert public.partner_confirm_handover(tok, v_code, 'Conductor A', '0300') = 'phone', 'phone must be +92 form';
  assert public.partner_confirm_handover(tok, v_code, 'Conductor A', '+923007654321') = 'ok', 'right code confirms';
  assert public.partner_confirm_handover(tok, v_code, 'Conductor A', null) = 'done', 'second confirm is a no-op';
  assert (public.partner_manifest_view(tok) ->> 'conductor') = 'Conductor A', 'confirmation visible';

  -- cannot reissue a confirmed handover
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.issue_manifest_handover(m.id); exception when check_violation then failed := true; end;
  assert failed, 'confirmed handover cannot be reissued';

  -- five wrong codes lock the link
  res := public.issue_manifest_handover(m2.id);
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  for i in 1..5 loop
    perform public.partner_confirm_handover(res ->> 'token', 'xxxxxx', 'Conductor B', null);
  end loop;
  assert public.partner_confirm_handover(res ->> 'token', res ->> 'code', 'Conductor B', null) = 'locked',
    'five wrong codes lock the link';

  -- anon cannot read the table directly
  failed := false;
  begin perform 1 from public.manifest_handovers; exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot read handovers';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
