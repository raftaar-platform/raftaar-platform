-- T-148 (FL-29): on-demand local delivery. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_shop uuid := gen_random_uuid(); r_near uuid := gen_random_uuid(); r_far uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
  isb uuid; city uuid; s_id uuid; res jsonb; jid uuid; off uuid; v_code text; failed boolean; v text; n int;
begin
  -- Tax rules are real data on the live database (T-173); this test sets its own (rolled back).
  delete from public.tax_rules;
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_shop, 'lj1@example.test'), (r_near, 'lj2@example.test'), (r_far, 'lj3@example.test'), (adm, 'lj4@example.test');
  insert into public.profiles (id, full_name) values (u_shop, 'LJ Shop'), (r_near, 'LJ Near'), (r_far, 'LJ Far'), (adm, 'LJ Admin') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  insert into public.sellers (business_name, status) values ('Corner Shop', 'active') returning id into s_id;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_shop, 'seller_owner', s_id);
  insert into public.riders (profile_id, home_node_id, kind) values (r_near, isb, 'employee'), (r_far, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', adm, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id in (r_near, r_far);
  update public.riders set active = true where profile_id in (r_near, r_far);
  -- shop at 33.700,73.050; near rider 1 km away; far rider ~9 km away
  insert into public.rider_presence (rider_id, online, lat, lng, accuracy_m) values
    (r_near, true, 33.709, 73.050, 10), (r_far, true, 33.780, 73.050, 10);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  -- A. quote: ~5.2 km road -> Rs 150 + 3 x Rs 30
  res := public.quote_local_delivery(33.700, 73.050, 33.736, 73.050);
  assert (res ->> 'fee_minor')::bigint = 24000 and (res ->> 'rider_earning_minor')::bigint = 19200, 'A: quote ' || res::text;
  failed := false;
  begin perform public.request_local_delivery(s_id, city, 'Shop 3, F-10 Markaz', 33.700, 73.050, 'House 9, Street 4, F-11', 33.736, 73.050,
      'Ahmed', '+923001234500', 800, 50000);
  exception when check_violation then failed := sqlerrm = 'NO_COD_YET'; end;
  assert failed, 'A: no COD in phase 1';
  failed := false;
  begin perform public.request_local_delivery(s_id, city, 'Shop 3, F-10 Markaz', 33.700, 73.050, 'Far away place', 33.900, 73.050,
      'Ahmed', '+923001234500', 800, 0);
  exception when check_violation then failed := sqlerrm = 'TOO_FAR'; end;
  assert failed, 'A: over 15 km refused';
  res := public.request_local_delivery(s_id, city, 'Shop 3, F-10 Markaz', 33.700, 73.050, 'House 9, Street 4, F-11', 33.736, 73.050,
      'Ahmed', '+923001234500', 800, 0);
  jid := (res ->> 'id')::uuid;
  v_code := res ->> 'handover_code';
  assert v_code ~ '^[0-9]{4}$' and public.local_job_code(jid) = v_code, 'A: shop gets the code';

  -- B. only the near rider got an offer; the rider cannot read the code
  execute 'reset role';
  select count(*) into n from public.local_job_offers where job_id = jid;
  assert n = 1 and exists (select 1 from public.local_job_offers where job_id = jid and rider_id = r_near
                           and expires_at <= now() + interval '45 seconds'), 'B: one offer, 45 s';
  select id into off from public.local_job_offers where job_id = jid and rider_id = r_near;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', r_near, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform 1 from private.local_job_codes; exception when insufficient_privilege then failed := true; end;
  assert failed, 'B: code hidden from riders';
  assert public.local_job_code(jid) is null, 'B: rider cannot fetch the code';

  -- C. accept, pick up, deliver with the right code near the drop
  assert jsonb_array_length(public.rider_local_feed() -> 'offers') = 1, 'C: offer in feed';
  assert public.respond_local_offer(off, true) = 'ok', 'C: accepted';
  assert public.rider_local_feed() -> 'job' ->> 'id' = jid::text, 'C: job in hand';
  assert public.local_job_delivered(jid, v_code, 33.736, 73.050) = 'not_picked_up', 'C: pick up first';
  assert public.local_job_picked_up(jid) = 'ok', 'C: picked up';
  assert public.local_job_delivered(jid, case when v_code = '0000' then '1111' else '0000' end, 33.736, 73.050) = 'wrong_code', 'C: wrong code';
  assert public.local_job_delivered(jid, v_code, 33.700, 73.050) = 'too_far_from_drop', 'C: must be at the drop';
  v := public.local_job_delivered(jid, v_code, 33.7361, 73.0501);
  assert v = 'ok', 'C: delivered ' || v;

  execute 'reset role';
  -- D. money: seller charged Rs 240, rider earns Rs 192, Raftaar keeps Rs 48; journal balances
  assert (select sum(e.amount_minor) from public.ledger_entries e join public.local_jobs l on l.journal_id = e.journal_id where l.id = jid) = 0,
    'D: balanced';
  assert (select e.amount_minor from public.ledger_entries e join public.local_jobs l on l.journal_id = e.journal_id
          join public.ledger_accounts a on a.id = e.account_id where l.id = jid and a.type = 'RIDER_EARNINGS') = -19200, 'D: rider 80%';
  assert (select e.amount_minor from public.ledger_entries e join public.local_jobs l on l.journal_id = e.journal_id
          join public.ledger_accounts a on a.id = e.account_id where l.id = jid and a.type = 'SELLER_PAYABLE') = 24000, 'D: seller charged';

  -- E. a search with no rider in range expires after 10 minutes
  update public.rider_presence set online = false where rider_id = r_near;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_shop, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  jid := (public.request_local_delivery(s_id, city, 'Shop 3, F-10 Markaz', 33.700, 73.050, 'House 2, Street 1, F-10', 33.710, 73.050,
      'Bilal', '+923001234511', 500, 0) ->> 'id')::uuid;
  execute 'reset role';
  update public.local_jobs set search_until = now() - interval '1 second' where id = jid;
  perform private.local_dispatch_tick();
  assert (select status from public.local_jobs where id = jid) = 'EXPIRED', 'E: expired';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
