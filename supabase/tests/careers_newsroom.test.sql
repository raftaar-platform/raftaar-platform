-- Careers and newsroom: public reads, careers-form applications with a CV, admin review and
-- openings, news drafts and publishing. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); u uuid := gen_random_uuid(); isb uuid; op uuid; rider_op uuid; r jsonb;
  np uuid; n int;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) values (adm, 'cn-admin@example.test'), (u, 'cn-user@example.test');
  insert into public.profiles (id, full_name) values (adm, 'Admin'), (u, 'Ahmed') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  select id into op from public.job_openings where slug = 'customer-support';
  select id into rider_op from public.job_openings where slug = 'rider';
  insert into storage.objects (bucket_id, name, owner) values ('job-cvs', u::text || '/cv.pdf', u);

  -- anyone can read active openings and published news
  execute 'set local role anon';
  select count(*) into n from public.job_openings;
  assert n >= 6, 'openings visible to the public: ' || n;
  execute 'reset role';

  -- applicant
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    perform public.apply_for_job(rider_op, 'Ahmed', '+923001234567', isb, 'Matric', 1, u::text || '/cv.pdf');
    raise exception 'rider opening must use its own flow';
  exception when check_violation then null;
  end;
  begin
    perform public.apply_for_job(op, 'Ahmed', '+923001234567', isb, 'Intermediate', 2, u::text || '/missing.pdf');
    raise exception 'missing CV must fail';
  exception when check_violation then null;
  end;
  r := public.apply_for_job(op, 'Ahmed', '+923001234567', isb, 'Intermediate', 2, u::text || '/cv.pdf', 'Evenings ok');
  assert r ->> 'ref' like 'RXJ-%' and not (r ->> 'repeat')::boolean, 'applied ' || r::text;
  assert (public.apply_for_job(op, 'Ahmed', '+923001234567', isb, 'Intermediate', 2, u::text || '/cv.pdf') ->> 'repeat')::boolean, 'repeat is safe';
  assert jsonb_array_length(public.my_job_applications()) = 1, 'sees own application';
  begin
    perform public.job_application_queue();
    raise exception 'queue is admin only';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_news_post(null, 'hack-post', 'Hack', 'ہیک', 'Not allowed here', 'یہاں اجازت نہیں', 'Body text here', 'متن یہاں ہے', true);
    raise exception 'news is admin only';
  exception when insufficient_privilege then null;
  end;

  -- admin reviews, edits an opening, writes news
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.job_application_queue();
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'name' = 'Ahmed' and e ->> 'status' = 'NEW'), 'in queue';
  perform public.review_job_application((select id from public.job_applications where applicant_id = u), 'SHORTLISTED', 'Call for interview');
  perform public.save_job_opening(op, 'customer-support', 'office', 'job', 'Customer support officer', 'کسٹمر سپورٹ آفیسر',
    'Answer calls and solve complaints for customers.', 'کالز کا جواب اور شکایات حل کرنا۔', array['Intermediate'], array['انٹرمیڈیٹ'], null, false, 30);
  np := public.save_news_post(null, 'raftaar-launch', 'Raftaar Express launches', 'رفتار ایکسپریس کا آغاز',
    'Our courier service is launching soon.', 'ہماری کورئیر سروس جلد شروع ہو رہی ہے۔', 'Full story here.', 'پوری خبر یہاں۔', false);
  execute 'reset role';
  assert (select status from public.job_applications where applicant_id = u) = 'SHORTLISTED', 'shortlisted';

  execute 'set local role anon';
  assert not exists (select 1 from public.job_openings where slug = 'customer-support'), 'closed opening hidden';
  assert not exists (select 1 from public.news_posts where slug = 'raftaar-launch'), 'draft hidden';
  execute 'reset role';

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.save_news_post(np, 'raftaar-launch', 'Raftaar Express launches', 'رفتار ایکسپریس کا آغاز',
    'Our courier service is launching soon.', 'ہماری کورئیر سروس جلد شروع ہو رہی ہے۔', 'Full story here.', 'پوری خبر یہاں۔', true);
  execute 'reset role';
  execute 'set local role anon';
  assert exists (select 1 from public.news_posts where slug = 'raftaar-launch' and published_at is not null), 'published visible';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
