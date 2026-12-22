-- T-155 (ADR 0034): what we owe carriers is booked on arrival (per crate / per trip) or at month
-- end (hold rent), held on shortages, and paid from the company bank with two people.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid();
  isb uuid; rwp uuid; cor uuid; op_bus uuid; op_truck uuid; c_hold uuid; c_box uuid; c_trip uuid;
  m1 uuid; m2 uuid; m3 uuid; cr uuid; r jsonb; failed boolean; pay uuid; line uuid;
  mon date := date_trunc('month', private.pk_now())::date; ap uuid; bal0 bigint; rent bigint;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into rwp from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email) values (f1, 'cp1@example.test'), (f2, 'cp2@example.test');
  insert into public.profiles (id, full_name) values (f1, 'CP Fin 1'), (f2, 'CP Fin 2') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (f1, 'finance'), (f2, 'admin');
  insert into public.transport_operators (name, kind) values ('Pay Movers', 'bus_company') returning id into op_bus;
  insert into public.transport_operators (name, kind) values ('Truck Owner Bashir', 'truck_owner') returning id into op_truck;
  insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours)
  values (isb, rwp, op_bus, 6) returning id into cor;
  insert into public.carrier_contracts (operator_id, corridor_id, type, monthly_rent_minor, valid_from, status, created_by, approved_by, approved_at)
  values (op_bus, cor, 'MONTHLY_HOLD', 3100000, mon, 'ACTIVE', f1, f2, now()) returning id into c_hold;
  insert into public.carrier_contracts (operator_id, corridor_id, type, box_rate_minor, valid_from, status, created_by, approved_by, approved_at)
  values (op_bus, cor, 'PER_BOX', 30000, mon, 'ACTIVE', f1, f2, now()) returning id into c_box;
  insert into public.carrier_contracts (operator_id, type, valid_from, status, created_by, approved_by, approved_at)
  values (op_truck, 'PER_TRIP', mon, 'ACTIVE', f1, f2, now()) returning id into c_trip;
  insert into public.manifests (code, corridor_id, vehicle_number, driver_name, carrier_contract_id, created_by)
  values ('MF-CP-1', cor, 'LES-1111', 'Bilal', c_box, f1) returning id into m1;
  insert into public.manifests (code, corridor_id, vehicle_number, driver_name, carrier_contract_id, trip_amount_minor, created_by)
  values ('MF-CP-2', cor, 'TRK-2222', 'Bashir', c_trip, 2500000, f1) returning id into m2;
  insert into public.manifests (code, corridor_id, vehicle_number, driver_name, carrier_contract_id, created_by)
  values ('MF-CP-3', cor, 'LES-3333', 'Kamran', c_box, f1) returning id into m3;
  for i in 1..4 loop
    insert into public.crates (code, origin_node_id, destination_node_id, status, seal_number, sealed_at)
    values ('CR-T155-' || i, isb, rwp, 'SEALED', 'SEAL-55' || i, now()) returning id into cr;
    insert into public.manifest_crates (manifest_id, crate_id) values (case when i <= 3 then m1 else m3 end, cr);
  end loop;
  insert into public.linehaul_exceptions (kind, crate_id, node_id) values ('SEAL_MISMATCH', cr, rwp);
  update public.manifests set status = 'LOCKED', locked_at = now() where id in (m1, m2, m3);
  ap := private.ledger_account('CARRIER_PAYABLE', 'PKR');
  bal0 := private.account_balance(ap);

  -- A. arrival books what we owe: 3 crates x Rs 300; truck trip Rs 25,000; seal problem held
  update public.manifests set status = 'ARRIVED', arrived_at = now() where id in (m1, m2, m3);
  update public.manifests set status = 'ARRIVED' where id = m1; -- no second line
  assert (select amount_minor from public.carrier_bill_lines where manifest_id = m1) = 90000
     and (select quantity from public.carrier_bill_lines where manifest_id = m1) = 3, 'A: per crate';
  assert (select amount_minor from public.carrier_bill_lines where manifest_id = m2) = 2500000, 'A: per trip';
  assert (select held from public.carrier_bill_lines where manifest_id = m3), 'A: held on seal problem';
  assert (select count(*) from public.carrier_bill_lines where manifest_id in (m1, m2, m3)) = 3, 'A: one line per manifest';
  assert private.account_balance(ap) - bal0 = -(90000 + 2500000 + 30000), 'A: payable booked';

  -- B. month-end hold rent, once
  assert private.accrue_carrier_rent(mon) >= 1, 'B: rent booked';
  assert private.accrue_carrier_rent(mon) = 0, 'B: once a month';
  select amount_minor into rent from public.carrier_bill_lines where contract_id = c_hold and period_month = mon;
  assert rent = 3100000, 'B: full month rent ' || rent;

  -- C. payments: finance records, someone else approves; never more than owed
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.carrier_payables();
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Pay Movers'
    and (e ->> 'to_pay_minor')::bigint = 90000 + 3100000 and (e ->> 'held_minor')::bigint = 30000), 'C: bus owed ' || r::text;
  assert public.record_carrier_payment(op_truck, 2500001, 'bank_transfer', 'IBFT 778812', current_date) = 'more_than_owed', 'C: cap';
  assert public.record_carrier_payment(op_truck, 2500000, 'bank_transfer', '!', current_date) = 'reference', 'C: reference';
  assert public.record_carrier_payment(op_truck, 2500000, 'bank_transfer', 'IBFT 778812', current_date) = 'ok', 'C: recorded';
  assert public.record_carrier_payment(op_truck, 100, 'raast', 'RAAST 1', current_date) = 'more_than_owed', 'C: pending counts';
  select id into pay from public.carrier_payments where operator_id = op_truck;
  assert public.approve_carrier_payment(pay) = 'same_person', 'C: maker cannot approve';
  perform set_config('request.jwt.claims', json_build_object('sub', f2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.approve_carrier_payment(pay) = 'ok', 'C: approved';
  assert public.approve_carrier_payment(pay) = 'not_pending', 'C: once';
  r := public.carrier_payables();
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Truck Owner Bashir'
    and (e ->> 'paid_minor')::bigint = 2500000 and (e ->> 'to_pay_minor')::bigint = 0), 'C: truck paid ' || r::text;

  -- D. releasing the held line makes it payable
  select id into line from public.carrier_bill_lines where manifest_id = m3;
  assert public.release_carrier_line(line) = 'ok', 'D: released';
  r := public.carrier_payables();
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Pay Movers'
    and (e ->> 'to_pay_minor')::bigint = 90000 + 3100000 + 30000), 'D: now payable';
  execute 'reset role';
  assert private.account_balance(ap) - bal0 = -(90000 + 30000 + 3100000), 'D: ledger matches what is still owed';
  assert exists (select 1 from public.audit_log where action = 'carrier.payment_posted'), 'D: audited';

  raise exception 'ALL_TESTS_PASSED';
end $$;
