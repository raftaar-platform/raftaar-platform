-- T-050 email OTP login (founder: email first; phone later).
--
-- Supabase Auth makes the 6-digit code; this "Send Email" hook hands it to our own outbox,
-- so login emails go through Brevo from no-reply@raftaarexpress.pk in Urdu or English,
-- ahead of every other email. The hook is switched on in the dashboard
-- (Authentication -> Hooks -> Send Email -> Postgres: public.auth_send_email_hook).

insert into public.email_templates (template, locale, subject, body) values
('login_otp', 'en', 'Raftaar Express login code: {{code}}',
 E'Your Raftaar Express login code is {{code}}.\n\nIt works for {{minutes}} minutes. Never share this code with anyone, including Raftaar staff.\n\nIf you did not try to sign in, you can ignore this email.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('login_otp', 'ur', 'Raftaar Express: لاگ اِن کوڈ {{code}}',
 E'رفتار ایکسپریس میں لاگ اِن کا کوڈ {{code}} ہے۔\n\nیہ {{minutes}} منٹ تک چلے گا۔ یہ کوڈ کسی کو نہ بتائیں، رفتار کے عملے کو بھی نہیں۔\n\nاگر آپ نے لاگ اِن کی کوشش نہیں کی تو اس ای میل کو نظر انداز کر دیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.')
on conflict do nothing;

-- Login codes jump the queue, together with delivery codes.
create or replace function private.send_due_emails()
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    order by (template in ('login_otp', 'delivery_otp')) desc, id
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
end $function$;

-- The hook. Event shape (Supabase Auth): { user: {id, email, user_metadata}, email_data: {token, email_action_type, ...} }
-- Returns {} on success, or {"error": {...}} so Auth shows a clear failure.
create function public.auth_send_email_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  to_email text := lower(event #>> '{user,email}');
  code text := event #>> '{email_data,token}';
  loc text := coalesce(nullif(event #>> '{user,user_metadata,locale}', ''),
                       (select p.preferred_locale from public.profiles p where p.id = (event #>> '{user,id}')::uuid),
                       'ur');
begin
  if to_email is null or code is null or code !~ '^\d{6}$' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'No email address or code to send'));
  end if;
  if loc not in ('en', 'ur') then loc := 'ur'; end if;
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', to_email, 'login_otp', loc,
          jsonb_build_object('code', code, 'minutes', '10'),
          'login:' || to_email || ':' || md5(code || clock_timestamp()::text));
  perform private.send_due_emails();   -- hand over now instead of waiting for the 20-second sweep
  return '{}'::jsonb;
exception when others then
  return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'Could not queue the login email'));
end $$;

revoke all on function public.auth_send_email_hook(jsonb) from public, anon, authenticated;
grant execute on function public.auth_send_email_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;

-- A profile for every person who signs up through Supabase Auth (email). Roles are given
-- separately (seller onboarding, staff invites); a new person starts as 'pending'.
create function private.create_profile_for_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  nm text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1));
begin
  if length(nm) < 2 then nm := 'New user'; end if;
  insert into public.profiles (id, full_name, email, preferred_locale)
  values (new.id, left(nm, 120), lower(new.email),
          case when new.raw_user_meta_data ->> 'locale' in ('en', 'ur') then new.raw_user_meta_data ->> 'locale' else 'ur' end)
  on conflict (id) do nothing;
  return new;
end $$;

-- Only real sign-ups (Auth sets the provider); rows created directly by tests or admin scripts are left alone.
create trigger on_auth_user_created after insert on auth.users
  for each row when (new.raw_app_meta_data ->> 'provider' = 'email' and new.email is not null)
  execute function private.create_profile_for_new_user();
