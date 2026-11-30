-- T-069 email sender. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
-- Never sends a real email: sending stays disabled and provider answers are simulated.

do $$
declare
  u_rider uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_sel uuid := gen_random_uuid();
  r record; p jsonb; id1 bigint; id2 bigint; id3 bigint; id4 bigint; n int; failed boolean; t text;
begin
  -- every template the system queues exists in Urdu and English
  foreach t in array array['parcel_out_for_delivery', 'parcel_delivered', 'parcel_attempt_failed', 'parcel_returning',
                           'delivery_otp', 'rider_doc_reviewed', 'rider_doc_expiring', 'rider_paused_documents'] loop
    select count(*) into n from public.email_templates where template = t and locale in ('en', 'ur');
    assert n = 2, t || ' has Urdu and English wording';
  end loop;

  -- rendering
  select * into r from private.render_email('parcel_out_for_delivery', 'ur', '{"awb": "REPK0000000018"}');
  assert r.subject like '%REPK0000000018%', 'placeholder filled in subject';
  assert r.html_body like '<div dir="rtl"%', 'Urdu email is right-to-left';
  assert r.text_body not like '%{{%', 'no placeholders left';
  select * into r from private.render_email('delivery_otp', 'en', '{"awb": "<b>X</b>", "code": "482913", "minutes": "15"}');
  assert r.html_body like '%&lt;b&gt;X&lt;/b&gt;%' and r.html_body not like '%<b>X</b>%', 'values are HTML-escaped';
  assert r.text_body like '%482913%' and r.html_body like '%<br>%', 'code in text, line breaks in HTML';
  select * into r from private.render_email('parcel_delivered', 'ar', '{"awb": "A1"}');
  assert r.html_body like '<div dir="ltr"%', 'missing language falls back to English';
  select * into r from private.render_email('rider_doc_reviewed', 'en', '{"kind": "selfie", "status": "VERIFIED"}');
  assert r.text_body not like '%{{reason}}%', 'missing values leave no placeholder';
  failed := false;
  begin perform private.render_email('no_such_template', 'en', '{}'); exception when no_data_found then failed := true; end;
  assert failed, 'unknown template is an error, not a blank email';

  -- provider payload
  insert into auth.users (id, email) values (u_rider, 'rider@example.test'), (u_adm, 'admin@example.test'), (u_sel, 'seller@example.test');
  insert into public.profiles (id, full_name) values (u_rider, 'Rider'), (u_adm, 'Admin'), (u_sel, 'Seller');
  insert into public.role_assignments (profile_id, role) values (u_adm, 'admin');
  insert into public.notifications (channel, recipient_id, template, payload, dedupe_key)
  values ('EMAIL', u_rider, 'rider_paused_documents', '{}', 't069:1') returning id into id1;
  p := private.brevo_payload(id1);
  assert p #>> '{to,0,email}' = 'rider@example.test', 'recipient resolved from the profile';
  assert p #>> '{sender,email}' = 'no-reply@raftaarexpress.pk', 'sender from settings';
  assert p::text not ilike '%api-key%', 'no secret in the request body';
  assert p #>> '{headers,X-Raftaar-Notification}' = id1::text, 'notification id travels with the email';

  -- a new database starts with sending off; the founders switched it on in production
  -- on 30 Nov 2026, so the test turns it off here (rolled back) to check the off switch
  assert (select column_default from information_schema.columns
          where table_schema = 'public' and table_name = 'email_settings' and column_name = 'enabled') = 'false',
         'sending starts disabled on a fresh database';
  update public.email_settings set enabled = false where id;
  assert private.send_due_emails() = 0, 'disabled sender hands nothing over';
  assert (select provider_request_id from public.notifications where id = id1) is null, 'nothing in flight';

  -- simulated provider answers
  insert into public.notifications (channel, recipient_email, template, payload, dedupe_key, provider_request_id, handed_over_at, attempts)
  values ('EMAIL', 'a@example.test', 'parcel_delivered', '{"awb":"A1"}', 't069:ok', -900001, now(), 1) returning id into id2;
  insert into public.notifications (channel, recipient_email, template, payload, dedupe_key, provider_request_id, handed_over_at, attempts)
  values ('EMAIL', 'b@example.test', 'parcel_delivered', '{"awb":"A2"}', 't069:err', -900002, now(), 1) returning id into id3;
  insert into public.notifications (channel, recipient_email, template, payload, dedupe_key, provider_request_id, handed_over_at, attempts)
  values ('EMAIL', 'c@example.test', 'parcel_delivered', '{"awb":"A3"}', 't069:last', -900003, now(), 5) returning id into id4;
  insert into net._http_response (id, status_code, content, created)
  values (-900001, 201, '{"messageId":"<abc@brevo>"}', now()),
         (-900002, 500, '{"message":"temporary"}', now()),
         (-900003, 400, '{"message":"invalid"}', now());
  perform private.reconcile_emails();
  select * into r from public.notifications where id = id2;
  assert r.status = 'SENT' and r.sent_at is not null and r.provider_message_id = '<abc@brevo>', 'accepted email marked sent';
  select * into r from public.notifications where id = id3;
  assert r.status = 'PENDING' and r.provider_request_id is null and r.send_after > now() + interval '1 minute'
     and r.last_error like 'HTTP 500%', 'failed email retried later with backoff';
  select * into r from public.notifications where id = id4;
  assert r.status = 'FAILED', 'gives up after the maximum attempts';

  update public.notifications set provider_request_id = -900004, handed_over_at = now() - interval '11 minutes' where id = id3;
  perform private.reconcile_emails();
  select * into r from public.notifications where id = id3;
  assert r.provider_request_id is null and r.last_error = 'no response', 'no answer in 10 minutes counts as a failed try';

  -- daily cap
  update public.email_settings set daily_cap = 1 where id;
  assert private.email_quota_left() = 0, 'cap reached after one email today';
  update public.email_settings set daily_cap = 280 where id;

  -- admins only
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sel, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.email_templates;
  assert n = 0, 'sellers cannot read email wording';
  update public.email_settings set enabled = true where id;
  get diagnostics n = row_count;
  assert n = 0, 'sellers cannot switch sending on';
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  update public.email_templates set subject = 'Parcel {{awb}} has arrived' where template = 'parcel_delivered' and locale = 'en';
  get diagnostics n = row_count;
  assert n = 1, 'admins can edit wording';
  execute 'reset role';
  select * into r from private.render_email('parcel_delivered', 'en', '{"awb": "A9"}');
  assert r.subject = 'Parcel A9 has arrived', 'edited wording used immediately';

  assert not has_function_privilege('authenticated', 'private.send_due_emails()', 'execute'), 'clients cannot trigger sending';
  assert exists (select 1 from cron.job where jobname = 'email-sender'), 'sender runs on a schedule';

  raise exception 'ALL_TESTS_PASSED';
end $$;
