-- T-069: email sender (ADR 0005).
--
-- The notifications outbox is delivered by the database itself: pg_cron runs every
-- 20 seconds, renders due emails from admin-editable templates (Urdu and English) and
-- posts them to Brevo with pg_net. Responses are reconciled on the next run: success
-- marks SENT, failure retries with exponential backoff, then FAILED. OTP emails go
-- first. A daily cap keeps us inside the provider's free plan.
-- The Brevo API key lives only in Supabase Vault (secret name 'brevo_api_key').
-- Sending is OFF until the founders verify the domain and switch it on.

create extension if not exists pg_net;

alter table public.notifications add column provider_request_id bigint;
alter table public.notifications add column provider_message_id text;
alter table public.notifications add column handed_over_at timestamptz;
create index notifications_in_flight_idx on public.notifications (provider_request_id)
  where provider_request_id is not null;

create table public.email_settings (
  id            boolean primary key default true check (id),
  enabled       boolean not null default false,
  from_email    text not null default 'no-reply@raftaarexpress.pk' check (from_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  from_name     text not null default 'Raftaar Express' check (length(from_name) between 2 and 60),
  daily_cap     int not null default 280 check (daily_cap between 1 and 1000000),
  max_attempts  smallint not null default 5 check (max_attempts between 1 and 10),
  updated_at    timestamptz not null default now()
);
insert into public.email_settings default values;

create table public.email_templates (
  template    text not null check (template ~ '^[a-z_]{3,60}$'),
  locale      text not null check (locale in ('en', 'ur', 'ar', 'bn', 'ms')),
  subject     text not null check (length(subject) between 3 and 150),
  body        text not null check (length(body) between 10 and 4000),
  updated_at  timestamptz not null default now(),
  primary key (template, locale)
);
comment on table public.email_templates is
  'Email wording, editable by admins. Placeholders: {{name}} filled from the notification payload.';

insert into public.email_templates (template, locale, subject, body) values
('parcel_out_for_delivery', 'en', 'Your parcel {{awb}} is out for delivery',
 E'Assalam-o-Alaikum,\n\nYour Raftaar Express parcel {{awb}} is on its way to you today. Please keep your phone nearby. At the door the rider will ask for the delivery code we email you.\n\nThank you,\nRaftaar Express'),
('parcel_out_for_delivery', 'ur', 'آپ کا پارسل {{awb}} ڈیلیوری کے لیے روانہ ہو گیا ہے',
 E'السلام علیکم،\n\nرفتار ایکسپریس کا آپ کا پارسل {{awb}} آج آپ تک پہنچایا جا رہا ہے۔ براہ کرم فون پاس رکھیں۔ دروازے پر رائیڈر آپ سے وہ ڈیلیوری کوڈ پوچھے گا جو ہم آپ کو ای میل کریں گے۔\n\nشکریہ،\nرفتار ایکسپریس'),
('parcel_delivered', 'en', 'Parcel {{awb}} delivered',
 E'Assalam-o-Alaikum,\n\nYour parcel {{awb}} has been delivered. If anything is wrong with it, please reply to the seller or contact Raftaar Express within 48 hours.\n\nThank you for choosing Raftaar Express.'),
('parcel_delivered', 'ur', 'پارسل {{awb}} پہنچا دیا گیا',
 E'السلام علیکم،\n\nآپ کا پارسل {{awb}} پہنچا دیا گیا ہے۔ اگر اس میں کوئی مسئلہ ہو تو 48 گھنٹوں کے اندر سیلر یا رفتار ایکسپریس سے رابطہ کریں۔\n\nرفتار ایکسپریس کا انتخاب کرنے کا شکریہ۔'),
('parcel_attempt_failed', 'en', 'We could not deliver {{awb}} today',
 E'Assalam-o-Alaikum,\n\nWe tried to deliver your parcel {{awb}} today (attempt {{attempt}}) but could not reach you. We will try again on the next working day.\n\nRaftaar Express'),
('parcel_attempt_failed', 'ur', 'پارسل {{awb}} آج نہیں پہنچایا جا سکا',
 E'السلام علیکم،\n\nہم نے آج آپ کا پارسل {{awb}} پہنچانے کی کوشش کی (کوشش نمبر {{attempt}}) مگر آپ سے رابطہ نہیں ہو سکا۔ اگلے کام کے دن دوبارہ کوشش کی جائے گی۔\n\nرفتار ایکسپریس'),
('parcel_returning', 'en', 'Parcel {{awb}} is being returned to the seller',
 E'Assalam-o-Alaikum,\n\nAfter several attempts we could not deliver parcel {{awb}}, so it is being returned to the seller. Please contact the seller if you still want it.\n\nRaftaar Express'),
('parcel_returning', 'ur', 'پارسل {{awb}} سیلر کو واپس بھیجا جا رہا ہے',
 E'السلام علیکم،\n\nکئی کوششوں کے باوجود پارسل {{awb}} آپ تک نہیں پہنچایا جا سکا، اس لیے اسے سیلر کو واپس بھیجا جا رہا ہے۔ اگر آپ اب بھی یہ پارسل چاہتے ہیں تو سیلر سے رابطہ کریں۔\n\nرفتار ایکسپریس'),
('delivery_otp', 'en', 'Delivery code for parcel {{awb}}: {{code}}',
 E'Your delivery code for parcel {{awb}} is {{code}}.\n\nShare it with the rider only when the parcel is in your hands. It is valid for {{minutes}} minutes. Raftaar Express will never ask for this code by phone.'),
('delivery_otp', 'ur', 'پارسل {{awb}} کا ڈیلیوری کوڈ: {{code}}',
 E'پارسل {{awb}} کا آپ کا ڈیلیوری کوڈ {{code}} ہے۔\n\nیہ کوڈ رائیڈر کو صرف تب بتائیں جب پارسل آپ کے ہاتھ میں ہو۔ یہ {{minutes}} منٹ تک کارآمد ہے۔ رفتار ایکسپریس فون پر کبھی یہ کوڈ نہیں مانگے گا۔'),
('rider_doc_reviewed', 'en', 'Document review: {{kind}}',
 E'Assalam-o-Alaikum,\n\nYour document "{{kind}}" has been reviewed. Result: {{status}}.\n{{reason}}\n\nOpen the Raftaar rider app for details.'),
('rider_doc_reviewed', 'ur', 'دستاویز کا جائزہ: {{kind}}',
 E'السلام علیکم،\n\nآپ کی دستاویز "{{kind}}" کا جائزہ لے لیا گیا ہے۔ نتیجہ: {{status}}۔\n{{reason}}\n\nتفصیل کے لیے رفتار رائیڈر ایپ کھولیں۔'),
('rider_doc_expiring', 'en', 'Your {{kind}} expires in {{days}} days',
 E'Assalam-o-Alaikum,\n\nYour {{kind}} expires on {{expires_on}}. Please upload the renewed document in the rider app before then so your work is not paused.\n\nRaftaar Express'),
('rider_doc_expiring', 'ur', 'آپ کی {{kind}} کی میعاد {{days}} دن میں ختم ہو رہی ہے',
 E'السلام علیکم،\n\nآپ کی {{kind}} کی میعاد {{expires_on}} کو ختم ہو رہی ہے۔ براہ کرم اس سے پہلے رائیڈر ایپ میں نئی دستاویز اپلوڈ کر دیں تاکہ آپ کا کام نہ رکے۔\n\nرفتار ایکسپریس'),
('rider_paused_documents', 'en', 'Your rider account is paused',
 E'Assalam-o-Alaikum,\n\nOne of your documents has expired, so your account is paused and you will not receive jobs. Upload the renewed document in the rider app; your hub manager will review it.\n\nRaftaar Express'),
('rider_paused_documents', 'ur', 'آپ کا رائیڈر اکاؤنٹ عارضی طور پر روک دیا گیا ہے',
 E'السلام علیکم،\n\nآپ کی ایک دستاویز کی میعاد ختم ہو گئی ہے، اس لیے آپ کا اکاؤنٹ روک دیا گیا ہے اور آپ کو کام نہیں ملے گا۔ رائیڈر ایپ میں نئی دستاویز اپلوڈ کریں، آپ کا ہب مینیجر اس کا جائزہ لے گا۔\n\nرفتار ایکسپریس');

create function private.html_escape(p text) returns text
language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
$$;

-- Fill {{placeholders}}; unknown placeholders become empty. HTML values are escaped.
create function private.render_email(p_template text, p_locale text, p_payload jsonb,
  out subject text, out text_body text, out html_body text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.email_templates%rowtype;
  kv record;
  html text;
begin
  select * into t from public.email_templates where template = p_template and locale = p_locale;
  if not found then
    select * into t from public.email_templates where template = p_template and locale = 'en';
  end if;
  if not found then
    raise exception 'EMAIL_TEMPLATE_MISSING: %', p_template using errcode = 'no_data_found';
  end if;
  subject := t.subject;
  text_body := t.body;
  html := private.html_escape(t.body);
  for kv in select key, value from jsonb_each_text(coalesce(p_payload, '{}'::jsonb)) loop
    subject   := replace(subject, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    text_body := replace(text_body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    html      := replace(html, '{{' || kv.key || '}}', private.html_escape(kv.value));
  end loop;
  subject   := regexp_replace(subject, '\{\{[a-z_]+\}\}', '', 'g');
  text_body := regexp_replace(text_body, '\{\{[a-z_]+\}\}', '', 'g');
  html      := regexp_replace(html, '\{\{[a-z_]+\}\}', '', 'g');
  html_body := '<div dir="' || case when t.locale in ('ur', 'ar') then 'rtl' else 'ltr' end
            || '" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">'
            || replace(html, E'\n', '<br>') || '</div>';
end $$;

-- How many more emails may go out in the rolling last 24 hours.
create function private.email_quota_left() returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, s.daily_cap - (
    select count(*)::int from public.notifications n
    where n.channel = 'EMAIL'
      and (n.sent_at > now() - interval '24 hours'
           or (n.status = 'PENDING' and n.provider_request_id is not null))))
  from public.email_settings s;
$$;

-- Brevo request body for one notification (no secrets in it).
create function private.brevo_payload(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n public.notifications%rowtype;
  s public.email_settings%rowtype;
  to_email text;
  r record;
begin
  select * into n from public.notifications where id = p_id;
  select * into s from public.email_settings;
  to_email := coalesce(n.recipient_email, (select u.email from auth.users u where u.id = n.recipient_id));
  if to_email is null then
    return null;
  end if;
  select * into r from private.render_email(n.template, n.locale, n.payload);
  return jsonb_build_object(
    'sender', jsonb_build_object('email', s.from_email, 'name', s.from_name),
    'to', jsonb_build_array(jsonb_build_object('email', to_email)),
    'subject', r.subject, 'htmlContent', r.html_body, 'textContent', r.text_body,
    'tags', jsonb_build_array(n.template),
    'headers', jsonb_build_object('X-Raftaar-Notification', n.id::text));
end $$;

-- Settle answers from Brevo for emails already handed to pg_net.
create function private.reconcile_emails() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  done int := 0;
  maxa smallint := (select max_attempts from public.email_settings);
begin
  for r in
    select n.id, n.attempts, n.handed_over_at, resp.status_code, resp.content, resp.error_msg,
           resp.id is not null as answered
    from public.notifications n
    left join net._http_response resp on resp.id = n.provider_request_id
    where n.status = 'PENDING' and n.provider_request_id is not null
    for update of n skip locked
  loop
    if r.answered and r.status_code between 200 and 299 then
      update public.notifications
      set status = 'SENT', sent_at = now(), last_error = null,
          provider_message_id = left(substring(coalesce(r.content, '') from '"messageId"\s*:\s*"([^"]+)"'), 200)
      where id = r.id;
      done := done + 1;
    elsif r.answered or r.handed_over_at < now() - interval '10 minutes' then
      update public.notifications
      set provider_request_id = null,
          last_error = left(coalesce('HTTP ' || r.status_code::text || ': ' || r.content, r.error_msg, 'no response'), 500),
          status = case when r.attempts >= maxa then 'FAILED' else 'PENDING' end::public.notify_status,
          send_after = now() + make_interval(mins => power(2, least(r.attempts, 10))::int)
      where id = r.id;
      done := done + 1;
    end if;
  end loop;
  return done;
end $$;

-- Hand due emails to pg_net. Returns how many were handed over.
create function private.send_due_emails() returns int
language plpgsql security definer set search_path = '' as $$
declare
  s public.email_settings%rowtype;
  api_key text;
  quota int;
  n record;
  body jsonb;
  req bigint;
  sent int := 0;
begin
  perform private.reconcile_emails();
  select * into s from public.email_settings;
  if not s.enabled then
    return 0;
  end if;
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'brevo_api_key';
  if api_key is null or api_key = '' then
    return 0;
  end if;
  quota := least(private.email_quota_left(), 50);
  for n in
    select id from public.notifications
    where channel = 'EMAIL' and status = 'PENDING' and provider_request_id is null and send_after <= now()
    order by (template = 'delivery_otp') desc, id
    limit quota
    for update skip locked
  loop
    body := private.brevo_payload(n.id);
    if body is null then
      update public.notifications set status = 'SKIPPED', last_error = 'NO_EMAIL_ADDRESS' where id = n.id;
      continue;
    end if;
    select net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      body := body,
      headers := jsonb_build_object('api-key', api_key, 'content-type', 'application/json', 'accept', 'application/json'),
      timeout_milliseconds := 10000) into req;
    update public.notifications set provider_request_id = req, handed_over_at = now(), attempts = attempts + 1 where id = n.id;
    sent := sent + 1;
  end loop;
  return sent;
end $$;

select cron.schedule('email-sender', '20 seconds', 'select private.send_due_emails()');

revoke all on function private.html_escape(text), private.render_email(text, text, jsonb),
  private.email_quota_left(), private.brevo_payload(bigint), private.reconcile_emails(),
  private.send_due_emails() from public, anon, authenticated;

-- Admins edit wording and settings; nobody else sees them.
alter table public.email_settings enable row level security;
alter table public.email_templates enable row level security;
grant select, update on public.email_settings to authenticated;
grant select, insert, update on public.email_templates to authenticated;
create policy email_settings_admin on public.email_settings for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy email_templates_admin on public.email_templates for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create trigger email_settings_touch before update on public.email_settings
  for each row execute function private.touch_updated_at();
create trigger email_templates_touch before update on public.email_templates
  for each row execute function private.touch_updated_at();
