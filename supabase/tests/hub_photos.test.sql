-- T-546 photos on hub incidents and stock counts. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_st uuid := gen_random_uuid(); u_out uuid := gen_random_uuid(); u_fin uuid := gen_random_uuid();
  u_sel uuid := gen_random_uuid();
  isb uuid; other uuid; ex bigint; ex_other bigint; cid uuid; pid bigint; n int; failed boolean;
  p1 text; p2 text;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into other from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email) values (u_st, 'st-hp@example.test'), (u_out, 'out-hp@example.test'),
    (u_fin, 'fin-hp@example.test'), (u_sel, 'sel-hp@example.test');
  insert into public.profiles (id, full_name) values (u_st, 'Staff'), (u_out, 'Other hub'),
    (u_fin, 'Finance'), (u_sel, 'Ahmed');
  insert into public.role_assignments (profile_id, role, node_id) values
    (u_st, 'hub_staff', isb), (u_out, 'hub_staff', other);
  insert into public.role_assignments (profile_id, role) values (u_fin, 'finance');
  insert into public.linehaul_exceptions (kind, node_id, details) values ('SEAL_MISMATCH', isb, '{}')
    returning id into ex;
  insert into public.linehaul_exceptions (kind, node_id, details) values ('SEAL_MISMATCH', other, '{}')
    returning id into ex_other;
  p1 := isb::text || '/photo-1.jpg';
  p2 := isb::text || '/photo-2.jpg';

  execute 'set local role authenticated';

  -- A. staff of another hub cannot upload into this hub's folder
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin insert into storage.objects (bucket_id, name) values ('hub-photos', p1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: other hub cannot upload here';

  -- B. staff of this hub upload and link to an incident and to today's count
  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  insert into storage.objects (bucket_id, name) values ('hub-photos', p1), ('hub-photos', p2);
  pid := public.add_hub_photo(isb, 'incident', ex::text, p1);
  assert pid is not null, 'B: incident photo linked';
  cid := public.start_stock_count(isb);
  perform public.add_hub_photo(isb, 'count', cid::text, p2);
  select count(*) into n from public.hub_photos where node_id = isb;
  assert n = 2, 'B: staff sees both photos';

  -- C. refusals: missing file, wrong node's incident, another hub's folder, junk subject
  failed := false;
  begin perform public.add_hub_photo(isb, 'incident', ex::text, isb::text || '/missing.jpg');
  exception when check_violation then failed := sqlerrm = 'PHOTO_MISSING'; end;
  assert failed, 'C: missing file refused';
  failed := false;
  begin perform public.add_hub_photo(isb, 'incident', ex_other::text, p1);
  exception when no_data_found then failed := true; end;
  assert failed, 'C: incident of another node refused';
  failed := false;
  begin perform public.add_hub_photo(other, 'incident', ex_other::text, p1);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'C: not staff at the other node';
  failed := false;
  begin perform public.add_hub_photo(isb, 'parcel', ex::text, p1);
  exception when no_data_found then failed := true; end;
  assert failed, 'C: unknown subject refused';

  -- D. append-only
  failed := false;
  begin delete from public.hub_photos where id = pid;
  exception when check_violation or insufficient_privilege then failed := true; end;
  select count(*) into n from public.hub_photos where id = pid;
  assert n = 1, 'D: photo row cannot be deleted';

  -- E. finance reads rows and files; the other hub and a seller see nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.hub_photos where node_id = isb;
  assert n = 2, 'E: finance sees photos';
  select count(*) into n from storage.objects where bucket_id = 'hub-photos' and name in (p1, p2);
  assert n = 2, 'E: finance can read the files';
  select count(*) into n from public.hub_photo_feed(14) f where f.node_code = 'ISB-HUB-01';
  assert n = 2, 'E: finance feed lists both photos';
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  select count(*) into n from public.hub_photos where node_id = isb;
  assert n = 0, 'E: other hub sees no rows';
  select count(*) into n from storage.objects where bucket_id = 'hub-photos' and name in (p1, p2);
  assert n = 0, 'E: other hub cannot read files';
  failed := false;
  begin perform public.hub_photo_feed(14); exception when insufficient_privilege then failed := true; end;
  assert failed, 'E: hub staff cannot read the finance feed';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated')::text, true);
  select count(*) into n from public.hub_photos;
  assert n = 0, 'E: signed-in non-staff sees nothing';

  -- F. at most 5 photos per incident
  perform set_config('request.jwt.claims', json_build_object('sub', u_st, 'role', 'authenticated')::text, true);
  for i in 3..6 loop
    insert into storage.objects (bucket_id, name) values ('hub-photos', isb::text || '/photo-' || i || '.jpg');
    perform public.add_hub_photo(isb, 'incident', ex::text, isb::text || '/photo-' || i || '.jpg');
  end loop;
  insert into storage.objects (bucket_id, name) values ('hub-photos', isb::text || '/photo-7.jpg');
  failed := false;
  begin perform public.add_hub_photo(isb, 'incident', ex::text, isb::text || '/photo-7.jpg');
  exception when check_violation then failed := sqlerrm = 'TOO_MANY_PHOTOS'; end;
  assert failed, 'F: sixth photo refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
