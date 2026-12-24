-- T-306 (FL-31, ADR 0035): load board. Two bids on one load give one accepted carrier; an
-- unverified carrier cannot bid; the award ties the manifest at the bid price; no-shows suspend.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  st uuid := gen_random_uuid(); ad uuid := gen_random_uuid(); fi uuid := gen_random_uuid();
  isb uuid; rwp uuid; cor uuid; op_a uuid; op_b uuid; op_c uuid; c_a uuid; c_b uuid;
  m1 uuid; ld uuid; t_a text; t_b text; t_c text; r jsonb; win uuid;
  mon date := date_trunc('month', current_date)::date;
  pu timestamptz := now() + interval '6 hours'; ar timestamptz := now() + interval '20 hours';
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into rwp from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email) values (st, 'lb-st@example.test'), (ad, 'lb-ad@example.test'), (fi, 'lb-fi@example.test');
  insert into public.profiles (id, full_name) values (st, 'LB Staff'), (ad, 'LB Admin'), (fi, 'LB Fin') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role, node_id) values (st, 'hub_staff', isb);
  insert into public.role_assignments (profile_id, role) values (ad, 'admin'), (fi, 'finance');
  insert into public.transport_operators (name, kind) values ('Van Owner Ahmed', 'van_owner') returning id into op_a;
  insert into public.transport_operators (name, kind) values ('Truck Owner Bilal', 'truck_owner') returning id into op_b;
  insert into public.transport_operators (name, kind) values ('Unverified Kamran', 'truck_owner') returning id into op_c;
  insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours)
  values (isb, rwp, op_a, 6) returning id into cor;
  insert into public.carrier_contracts (operator_id, type, valid_from, status, created_by, approved_by, approved_at)
  values (op_a, 'PER_TRIP', mon, 'ACTIVE', fi, ad, now()) returning id into c_a;
  insert into public.carrier_contracts (operator_id, corridor_id, type, valid_from, status, created_by, approved_by, approved_at)
  values (op_b, cor, 'PER_TRIP', mon, 'ACTIVE', fi, ad, now()) returning id into c_b;
  insert into public.manifests (code, corridor_id, vehicle_number, created_by)
  values ('MF-LB-1', cor, 'TBD-0000', st) returning id into m1;

  execute 'set local role authenticated';
  -- A. admin issues personal links; staff cannot
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  t_a := public.issue_board_link(op_a); t_b := public.issue_board_link(op_b); t_c := public.issue_board_link(op_c);
  assert length(t_a) > 20 and t_a <> t_b, 'A: tokens';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin perform public.issue_board_link(op_a); assert false, 'A: staff blocked';
  exception when insufficient_privilege then null; end;

  -- B. origin staff post the draft manifest as a load
  assert public.post_freight_load(m1, 3000000, pu, ar, now() - interval '1 minute') = 'times', 'B: past deadline';
  assert public.post_freight_load(m1, 50, pu, ar, pu) = 'ceiling', 'B: ceiling';
  assert public.post_freight_load(m1, 3000000, pu, ar, pu - interval '1 hour') = 'ok', 'B: posted';
  assert public.post_freight_load(m1, 3000000, pu, ar, pu - interval '1 hour') = 'already_posted', 'B: once';
  select id into ld from public.freight_loads where manifest_id = m1;

  -- C. carriers bid on the public link; the unverified one cannot see or bid
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert public.board_view('nope') ->> 'result' = 'invalid', 'C: bad link';
  r := public.board_view(t_a);
  assert jsonb_array_length(r -> 'loads') = 1 and r -> 'loads' -> 0 ->> 'to' is not null, 'C: A sees load ' || r::text;
  assert jsonb_array_length(public.board_view(t_c) -> 'loads') = 0, 'C: unverified sees nothing';
  assert public.submit_freight_bid(t_c, ld, 2000000, pu + interval '8 hours') = 'no_contract', 'C: unverified cannot bid';
  assert public.submit_freight_bid(t_a, ld, 3000001, pu + interval '8 hours') = 'price', 'C: above ceiling';
  assert public.submit_freight_bid(t_a, ld, 2600000, ar + interval '1 hour') = 'eta', 'C: too late';
  assert public.submit_freight_bid(t_a, ld, 2600000, pu + interval '8 hours') = 'ok', 'C: A bids';
  assert public.submit_freight_bid(t_b, ld, 2400000, pu + interval '10 hours') = 'ok', 'C: B bids';
  assert public.submit_freight_bid(t_a, ld, 2400000, pu + interval '9 hours') = 'ok', 'C: A revises';

  -- D. award: same price, earlier arrival wins; exactly one winner; manifest tied at bid price
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.freight_bids where load_id = ld) = 2, 'C: one bid per carrier';
  assert public.award_freight_load(ld) = 'ok', 'D: awarded';
  assert public.award_freight_load(ld) = 'closed', 'D: once';
  select operator_id into win from public.freight_bids where load_id = ld and status = 'ACCEPTED';
  assert win = op_a, 'D: earlier arrival wins at equal price';
  assert (select count(*) from public.freight_bids where load_id = ld and status = 'ACCEPTED') = 1, 'D: one winner';
  assert (select count(*) from public.freight_bids where load_id = ld and status = 'LOST') = 1, 'D: other lost';
  assert (select carrier_contract_id = c_a and trip_amount_minor = 2400000 from public.manifests where id = m1), 'D: manifest tied';

  -- E. no-show: load reopens, manifest freed; second no-show suspends
  assert public.record_board_no_show(ld) = 'ok', 'E: no-show 1';
  assert (select f.status = 'OPEN' and m.carrier_contract_id is null from public.freight_loads f join public.manifests m on m.id = f.manifest_id where f.id = ld), 'E: reopened';
  assert public.award_freight_load(ld) = 'no_bids', 'E: lost bids cannot win';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert public.submit_freight_bid(t_a, ld, 2400000, pu + interval '9 hours') = 'ok', 'E: A bids again';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.award_freight_load(ld) = 'ok', 'E: re-awarded';
  assert public.record_board_no_show(ld) = 'ok', 'E: no-show 2';
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select suspended_until > now() and no_shows = 2 from public.board_links where operator_id = op_a), 'E: suspended';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert public.submit_freight_bid(t_a, ld, 2300000, pu + interval '9 hours') = 'suspended', 'E: suspended cannot bid';

  -- F. revoked link is invalid; staff can cancel; another hub's staff cannot act
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.revoke_board_link(op_b) = 'ok', 'F: revoked';
  begin perform public.cancel_freight_load(ld); assert false, 'F: admin not origin staff';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.cancel_freight_load(ld) = 'ok', 'F: cancelled';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert public.board_view(t_b) ->> 'result' = 'invalid', 'F: revoked link';

  raise exception 'ALL_TESTS_PASSED';
end $$;
