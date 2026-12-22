-- T-052 seller KYC tests (FL-02). Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); u3 uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  isb uuid; s1 uuid; s2 uuid; s3 uuid; n int; failed boolean; msg text; st public.kyc_status;
  q record; hold timestamptz;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email)
  select u, 'kyc' || i || '@example.test' from unnest(array[u1, u2, u3, adm]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email, preferred_locale)
  select u, 'KYC Person ' || i, 'kyc' || i || '@example.test', 'ur'
  from unnest(array[u1, u2, u3, adm]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');

  execute 'set local role authenticated';

  -- 1. profile creates a pending, draft seller owned by the caller
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.save_seller_profile('Ahmed Store', isb, 'Shop 4, Blue Area, Islamabad', '03001234567');
  exception when check_violation then failed := true; end;
  assert failed, 'phone must be in +92 form';
  s1 := public.save_seller_profile('Ahmed Store', isb, 'Shop 4, Blue Area, Islamabad', '+923001234567');
  select kyc_status into st from public.sellers where id = s1;
  assert st = 'draft', 'new seller starts as draft';
  assert (select count(*) from public.role_assignments where seller_id = s1 and profile_id = u1 and role = 'seller_owner') = 1,
    'caller becomes owner';
  assert public.save_seller_profile('Ahmed Store 2', isb, 'Shop 4, Blue Area, Islamabad', '+923001234567') = s1,
    'saving again updates the same seller';

  failed := false;
  begin perform public.submit_seller_kyc(); exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg like 'KYC_INCOMPLETE%cnic%payout%tax%', 'incomplete KYC lists what is missing: ' || coalesce(msg, '');

  -- 2. CNIC: stored as last 4 + hash; a second account with the same CNIC is blocked
  failed := false;
  begin perform public.submit_seller_cnic('12345-12345'); exception when check_violation then failed := true; end;
  assert failed, 'CNIC must have 13 digits';
  assert public.submit_seller_cnic('35202-1234567-1') = 'ok', 'CNIC saved';
  select count(*) into n from public.identity_documents where profile_id = u1 and number_last4 = '5671';
  assert n = 1, 'last 4 kept';
  assert not exists (select 1 from public.identity_documents where number_hash like '%3520212345671%'),
    'full number never stored';

  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  s2 := public.save_seller_profile('Bilal Mart', isb, 'Plot 9, I-8 Markaz, Islamabad', '+923111234567');
  assert public.submit_seller_cnic('3520212345671') = 'duplicate', 'same CNIC on a second account is blocked';
  assert not exists (select 1 from public.identity_documents where profile_id = u2), 'duplicate CNIC not saved';
  execute 'reset role';
  assert (select 'duplicate_cnic' = any (kyc_flags) from public.sellers where id = s2), 'duplicate flagged for admin';
  assert exists (select 1 from public.audit_log where action = 'kyc_duplicate_cnic' and entity_id = s2::text), 'duplicate audited';

  -- 3. documents must already be in the private bucket, inside the seller's own folder
  insert into storage.objects (bucket_id, name) values
    ('seller-kyc', s1 || '/cnic_front/f.jpg'), ('seller-kyc', s1 || '/cnic_back/b.jpg'),
    ('seller-kyc', s2 || '/cnic_front/x.jpg');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.add_seller_document('cnic_front', s1 || '/cnic_front/f.jpg');
  exception when check_violation then failed := true; end;
  assert failed, 'cannot attach a file from another seller''s folder';
  select count(*) into n from storage.objects where bucket_id = 'seller-kyc' and name like s1 || '/%';
  assert n = 0, 'another seller cannot see the files';

  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.add_seller_document('cnic_back', s1 || '/cnic_back/missing.jpg');
  exception when no_data_found then failed := true; end;
  assert failed, 'file must exist in storage';
  perform public.add_seller_document('cnic_front', s1 || '/cnic_front/f.jpg');
  perform public.add_seller_document('cnic_back', s1 || '/cnic_back/b.jpg');
  select count(*) into n from storage.objects where bucket_id = 'seller-kyc' and name like s1 || '/%';
  assert n = 2, 'owner can see own files';

  -- 4. payout account: IBAN or wallet checked; full number goes to Vault
  failed := false;
  begin perform public.set_seller_payout_account('bank_transfer', 'Ahmed Store', 'Test Bank', 'PK00');
  exception when check_violation then failed := true; end;
  assert failed, 'IBAN must be valid';
  perform public.set_seller_payout_account('jazzcash', 'Ahmed Store', null, '0300-1234567');
  assert (select account_last4 from public.seller_payout_accounts where seller_id = s1 and is_default) = '4567',
    'wallet last 4';

  -- 4b. T-177: NTN and STRN are required before review
  failed := false;
  begin perform public.submit_seller_kyc(); exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg like 'KYC_INCOMPLETE%tax%', 'tax ids required: ' || coalesce(msg, '');
  failed := false;
  begin perform public.set_my_tax_ids('12', '1234567890123'); exception when check_violation then failed := true; end;
  assert failed, 'NTN shape checked';
  failed := false;
  begin perform public.set_my_tax_ids('1234567-8', 'abc'); exception when check_violation then failed := true; end;
  assert failed, 'STRN shape checked';
  perform public.set_my_tax_ids('1234567-8', '3277876123456');
  assert (select ntn from public.sellers where id = s1) = '1234567-8', 'NTN saved';

  -- 5. submit locks the details
  perform public.submit_seller_kyc();
  select kyc_status into st from public.sellers where id = s1;
  assert st = 'submitted', 'submitted for review';
  failed := false;
  begin perform public.save_seller_profile('Changed', isb, 'Shop 4, Blue Area, Islamabad', '+923001234567');
  exception when check_violation then failed := true; end;
  assert failed, 'no edits while in review';

  -- 6. not bookable before approval; queue and decisions are admin only
  execute 'reset role';
  assert not private.seller_can_book(s1), 'unapproved seller cannot book';
  execute 'set local role authenticated';
  failed := false;
  begin perform * from public.seller_kyc_queue(); exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot open the review queue';
  failed := false;
  begin perform public.review_seller_kyc(s1, 'approve', 'A'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'sellers cannot approve themselves';

  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into q from public.seller_kyc_queue() where seller_id = s1;
  assert q.business_name = 'Ahmed Store 2' and q.cnic_last4 = '5671' and q.payout_last4 = '4567' and not q.overdue,
    'queue shows the application';
  failed := false;
  begin perform public.review_seller_kyc(s1, 'approve'); exception when check_violation then failed := true; end;
  assert failed, 'approval needs a risk tier';
  perform public.review_seller_kyc(s1, 'approve', 'B', 'Welcome');
  execute 'reset role';
  assert private.seller_can_book(s1), 'approved seller can book';
  assert (select risk_tier from public.sellers where id = s1) = 'B', 'tier saved';
  assert exists (select 1 from public.audit_log where action = 'kyc_approve' and entity_id = s1::text and actor_id = adm),
    'decision audited with the admin';
  assert exists (select 1 from public.notifications where template = 'seller_kyc_approved' and recipient_id = u1),
    'seller is emailed';
  assert (select verified_at is not null from public.identity_documents where profile_id = u1 and kind = 'cnic'),
    'CNIC marked verified';

  -- 7. changing the payout account after approval pauses payouts until re-approved
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.set_seller_payout_account('raast', 'Ahmed Store', 'Test Bank', 'PK36 TEST 0000 0011 2345 6702');
  execute 'reset role';
  select payout_hold_until into hold from public.sellers where id = s1;
  assert hold = 'infinity', 'payouts paused after a payout account change';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.approve_seller_payout_change(s1);
  execute 'reset role';
  select payout_hold_until into hold from public.sellers where id = s1;
  assert hold is null, 'payouts resume after re-approval';

  -- 8. changes requested and rejection need a reason; a rejected phone is flagged next time
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  s3 := public.save_seller_profile('Chand Traders', isb, 'Street 3, G-9 Markaz, Islamabad', '+923331234567');
  execute 'reset role';
  update public.sellers set kyc_status = 'submitted', kyc_submitted_at = now() - interval '30 hours' where id = s3;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into q from public.seller_kyc_queue() where seller_id = s3;
  assert q.overdue, 'over 24 hours shows as overdue';
  failed := false;
  begin perform public.review_seller_kyc(s3, 'reject', null, 'no'); exception when check_violation then failed := true; end;
  assert failed, 'rejection needs a reason';
  perform public.review_seller_kyc(s3, 'changes', null, 'Please upload a clearer CNIC photo');
  execute 'reset role';
  select kyc_status into st from public.sellers where id = s3;
  assert st = 'changes_requested', 'changes requested';
  update public.sellers set kyc_status = 'submitted' where id = s3;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.review_seller_kyc(s3, 'reject', null, 'Address could not be verified');
  execute 'reset role';
  assert (select status from public.sellers where id = s3) = 'closed', 'rejected seller is closed';
  perform private.kyc_overdue_reminders();

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.save_seller_profile('Bilal Mart', isb, 'Plot 9, I-8 Markaz, Islamabad', '+923331234567');
  execute 'reset role';
  assert (select 'matches_rejected_phone' = any (kyc_flags) from public.sellers where id = s2),
    'phone of a rejected seller is flagged';

  -- 9. privileges
  assert not has_function_privilege('anon', 'public.save_seller_profile(text, uuid, text, text)', 'execute'),
    'anon cannot sign up a seller';
  assert not has_function_privilege('authenticated', 'private.identity_hash(text, text)', 'execute'),
    'clients cannot compute identity hashes';
  assert not has_function_privilege('authenticated', 'private.seller_can_book(uuid)', 'execute'),
    'booking gate is server side';
  assert (select count(*) from public.seller_risk_tiers) = 3, 'three risk tiers';
  assert (select array_agg(cod_limit_minor order by tier) from public.seller_risk_tiers) = array[3000000, 2000000, 1000000]::bigint[],
    'tier limits A 30,000, B 20,000, C 10,000';
  assert not exists (select 1 from public.seller_risk_tiers where cod_limit_minor > 3000000),
    'no tier above the rider cash cap';

  raise exception 'ALL_TESTS_PASSED';
end $$;
