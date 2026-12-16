-- T-139 (FL-19): slip photos, bank/Raast matching, finance overview. Always rolls back;
-- success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  staff uuid := gen_random_uuid(); fin uuid := gen_random_uuid();
  isb uuid; n1 uuid; cur char(3) := 'PKR'; r jsonb; v_res text; failed boolean;
  d1 uuid; d2 uuid; line2 uuid; today date := private.pk_now()::date;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) values (staff, 'bm-staff@example.test'), (fin, 'bm-fin@example.test');
  insert into public.profiles (id, full_name) values (staff, 'Bank Staff'), (fin, 'Bank Finance') on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active)
  values ('TST-HUB-93', 'city_hub', 'Test hub C', isb, 'Asia/Karachi', true) returning id into n1;
  insert into public.role_assignments (profile_id, role, node_id) values (staff, 'counter_agent', n1);
  insert into public.role_assignments (profile_id, role) values (fin, 'finance');
  perform private.post_journal('counter_payment', cur, jsonb_build_array(
    jsonb_build_object('account', private.ledger_account('NODE_CASH', cur, p_node => n1), 'amount', 300000),
    jsonb_build_object('account', private.ledger_account('DELIVERY_REVENUE', cur), 'amount', -300000)));
  insert into storage.objects (bucket_id, name) values ('deposit-slips', n1::text || '/photo-1.jpg');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  -- A. slip photo must exist in this node's folder
  failed := false;
  begin perform public.record_bank_deposit(n1, 50000, 'HBL-1001', null, n1::text || '/missing.jpg');
  exception when check_violation then failed := sqlerrm = 'SLIP_PHOTO_MISSING'; end;
  assert failed, 'A: missing photo refused';
  d1 := (public.record_bank_deposit(n1, 50000, 'HBL-1001', null, n1::text || '/photo-1.jpg') ->> 'id')::uuid;
  d2 := (public.record_bank_deposit(n1, 70000, 'RAAST-2002') ->> 'id')::uuid;

  -- B. staff cannot import or see the bank view
  failed := false;
  begin perform public.bank_match_overview(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: staff cannot see bank matching';
  failed := false;
  begin perform public.import_bank_lines('[{"value_date":"2026-12-01","amount_minor":1,"reference":"x"}]');
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: staff cannot import';

  -- C. finance imports; slip in reference + same amount auto-matches; repeats skipped
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.import_bank_lines(jsonb_build_array(
    jsonb_build_object('channel', 'BANK', 'value_date', today, 'amount_minor', 50000, 'reference', 'Cash dep hbl-1001 ISB'),
    jsonb_build_object('channel', 'RAAST', 'value_date', today, 'amount_minor', 70000, 'reference', 'RAAST TRF 99887766')));
  assert (r ->> 'added')::int = 2 and (r ->> 'auto_matched')::int = 1, 'C: one auto match ' || r::text;
  r := public.import_bank_lines(jsonb_build_array(
    jsonb_build_object('channel', 'BANK', 'value_date', today, 'amount_minor', 50000, 'reference', 'Cash dep hbl-1001 ISB')));
  assert (r ->> 'skipped')::int = 1 and (r ->> 'added')::int = 0, 'C: repeat skipped';
  failed := false;
  begin perform public.import_bank_lines('[{"value_date":"bad","amount_minor":1,"reference":"x"}]');
  exception when check_violation then failed := sqlerrm = 'BAD_LINE'; end;
  assert failed, 'C: bad line refused';

  -- D. overview: the Raast deposit and line are unmatched; manual match needs note and same amount
  r := public.bank_match_overview();
  assert jsonb_array_length(r -> 'deposits') = 1 and jsonb_array_length(r -> 'lines') = 1, 'D: one open each';
  line2 := (r -> 'lines' -> 0 ->> 'id')::uuid;
  assert public.match_bank_line(line2, d2, 'ok') = 'note', 'D: note needed';
  assert public.match_bank_line(line2, d1, 'Raast ref differs from slip') = 'deposit_matched', 'D: d1 already matched';
  v_res := public.match_bank_line(line2, d2, 'Raast ref differs from slip');
  assert v_res = 'ok', 'D: manual match ' || v_res;
  assert public.match_bank_line(line2, d2, 'again please') = 'line_matched', 'D: once only';
  r := public.bank_match_overview();
  assert jsonb_array_length(r -> 'deposits') = 0 and (r ->> 'matched_count')::int = 2, 'D: all matched';
  assert exists (select 1 from jsonb_array_elements(r -> 'missing_closes') e where e ->> 'node' = 'TST-HUB-93'),
    'D: node with cash and no close yesterday is listed';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
