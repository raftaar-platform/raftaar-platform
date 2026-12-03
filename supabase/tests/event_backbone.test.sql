-- T-070 event backbone: outbox, fan-out, retry, dead-letter + alert, admin retry.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); u uuid := gen_random_uuid(); s1 uuid; isb uuid; rs uuid;
  e1 bigint; e2 bigint; jid bigint; n int; failed boolean; j jsonb; r jsonb; v_awb text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) values (a1, 'eb1@example.test'), (u, 'eb2@example.test'), (a2, 'eb3@example.test');
  insert into public.profiles (id, full_name, email) values (a1, 'Backbone Admin', 'eb1@example.test'), (u, 'Backbone Seller', 'eb2@example.test'), (a2, 'Backbone Admin 2', 'eb3@example.test')
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  create function private.t_eb_ok(p jsonb) returns void language plpgsql as $f$
  begin insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value) values (null, 'eb_test_ok', 'job', p ->> 'event_id', p); end $f$;
  create function private.t_eb_fail(p jsonb) returns void language plpgsql as $f$
  begin raise exception 'PARTNER_DOWN'; end $f$;
  insert into private.event_handlers (topic, handler, max_attempts) values
    ('test_eb.done', 'private.t_eb_ok'::regproc, 3),
    ('test_eb.*', 'private.t_eb_fail'::regproc, 2),
    ('parcel.booked', 'private.t_eb_ok'::regproc, 3);

  -- 1. fan-out: exact + wildcard; unrelated topic gets no jobs
  e1 := private.publish('test_eb.done', 'parcel', null, '{"x": 1}');
  e2 := private.publish('other.thing', 'parcel', null, '{}');
  assert (select count(*) from public.jobs where event_id = e1) = 2, 'two jobs';
  assert (select count(*) from public.jobs where event_id = e2) = 0, 'no jobs for unrelated';

  -- 2. worker: ok job done; failing job retries later
  n := private.run_jobs();
  assert (select status from public.jobs where event_id = e1 and handler = 'private.t_eb_ok'::regproc) = 'DONE', 'ok done';
  select id into jid from public.jobs where event_id = e1 and handler = 'private.t_eb_fail'::regproc;
  assert (select status = 'QUEUED' and attempts = 1 and run_after > now() and last_error like 'PARTNER_DOWN%' from public.jobs where id = jid), 'retry queued';
  assert exists (select 1 from public.audit_log where action = 'eb_test_ok' and entity_id = e1::text), 'handler ran with payload';

  -- 3. last try fails -> DEAD and admins emailed
  update public.jobs set run_after = now() - interval '1 second' where id = jid;
  perform private.run_jobs();
  assert (select status from public.jobs where id = jid) = 'DEAD', 'dead';
  assert exists (select 1 from public.notifications where template = 'job_dead_letter' and recipient_email = 'eb1@example.test' and payload ->> 'job' = jid::text), 'admin alerted';

  -- 4. a job stuck RUNNING goes back to the queue
  update public.jobs set status = 'RUNNING', locked_at = now() - interval '10 minutes', finished_at = null, run_after = now() + interval '1 hour' where event_id = e1 and handler = 'private.t_eb_ok'::regproc;
  perform private.run_jobs();
  assert (select status from public.jobs where event_id = e1 and handler = 'private.t_eb_ok'::regproc) = 'QUEUED', 'stuck job requeued';

  -- 5. booking a parcel publishes parcel.booked in the same transaction
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id) values ('EB Shop', 'active', 'approved', 'C', isb) returning id into s1;
  insert into public.role_assignments (profile_id, role, seller_id) values (u, 'seller_owner', s1);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 913, 'Backbone test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('eb-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800)));
  v_awb := r -> 'rows' -> 0 ->> 'awb';
  assert v_awb is not null, 'booked: ' || r::text;

  -- 6. sellers cannot see or retry jobs
  failed := false;
  begin perform public.admin_jobs_overview(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller blocked from overview';
  assert (select count(*) from public.jobs) = 0, 'seller sees no jobs';
  failed := false;
  begin perform public.admin_retry_job(jid, 'fixed partner'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller cannot retry';

  -- 7. admin sees the dead job and retries it with a reason (audited)
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := public.admin_jobs_overview();
  assert exists (select 1 from jsonb_array_elements(j -> 'dead') d where (d ->> 'id')::bigint = jid), 'overview: ' || left(j::text, 200);
  failed := false;
  begin perform public.admin_retry_job(jid, ''); exception when check_violation then failed := true; end;
  assert failed, 'reason required';
  perform public.admin_retry_job(jid, 'partner back online');
  execute 'reset role';
  assert (select status = 'QUEUED' and attempts = 0 from public.jobs where id = jid), 'requeued';
  assert exists (select 1 from public.audit_log where action = 'job_retried' and entity_id = jid::text), 'audited';
  assert exists (select 1 from public.outbox_events o join public.parcels p on p.id = o.aggregate_id
                 where p.awb = v_awb and o.topic = 'parcel.booked'), 'parcel.booked published';
  assert exists (select 1 from public.jobs jb join public.outbox_events o on o.id = jb.event_id join public.parcels p on p.id = o.aggregate_id
                 where p.awb = v_awb and jb.handler = 'private.t_eb_ok'::regproc), 'parcel job fanned out';
  failed := false;
  begin update public.outbox_events set payload = '{}' where id = e1; exception when others then failed := true; end;
  assert failed, 'outbox append-only';

  raise exception 'ALL_TESTS_PASSED';
end $$;
