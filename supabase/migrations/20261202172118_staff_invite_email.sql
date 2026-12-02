-- T-114 (founder feedback, 2 Dec 2026): staff invites now send an email, and can be resent.
--
-- Until now an invite only saved a row: the person had to be told separately to sign in.
-- Now invite_staff queues an email (Urdu + English) with a sign-in link that fills in the
-- invited address. resend_staff_invite sends it again: super admin only, open invites only,
-- at most once every 10 minutes and 5 times per invite. Audited. No change to roles or 2FA.

alter table public.staff_invites
  add column last_sent_at timestamptz,
  add column send_count smallint not null default 0 check (send_count between 0 and 20);

insert into public.email_templates (template, locale, subject, body) values
('staff_invite', 'en', 'You are invited to Raftaar Express as {{role}}',
 E'Assalam-o-Alaikum,\n\nYou have been invited to join the Raftaar Express team as {{role}}.\n\nTo accept, open this link and sign in with this email address ({{email}}). We will email you a 6-digit code; no password is needed:\n{{link}}\n\nAdmin and finance staff then set up two-step sign-in with an authenticator app (for example Google Authenticator).\n\nIf you did not expect this email, you can ignore it.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('staff_invite', 'ur', 'Raftaar Express: آپ کو {{role}} کے طور پر دعوت دی گئی ہے',
 E'السلام علیکم،\n\nآپ کو رفتار ایکسپریس کی ٹیم میں {{role}} کے طور پر شامل ہونے کی دعوت دی گئی ہے۔\n\nقبول کرنے کے لیے یہ لنک کھولیں اور اسی ای میل ({{email}}) سے لاگ اِن کریں۔ ہم آپ کو 6 ہندسوں کا کوڈ ای میل کریں گے، پاس ورڈ کی ضرورت نہیں:\n{{link}}\n\nایڈمن اور فنانس اسٹاف اس کے بعد Authenticator ایپ (مثلاً Google Authenticator) سے دو مرحلوں والا لاگ اِن سیٹ کریں گے۔\n\nاگر آپ کو یہ ای میل متوقع نہیں تھی تو اسے نظر انداز کر دیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

create function private.role_title(r public.app_role) returns text
language sql immutable set search_path = '' as $$
  select case r when 'super_admin' then 'Super admin' when 'admin' then 'Admin' when 'finance' then 'Finance'
    else initcap(replace(r::text, '_', ' ')) end;
$$;
revoke all on function private.role_title(public.app_role) from public, anon, authenticated;

-- Queue the invite email for one open invite and record it.
create function private.send_staff_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.staff_invites;
  st public.email_settings;
begin
  select * into inv from public.staff_invites where id = p_invite for update;
  select * into st from public.email_settings where id;
  insert into public.notifications (channel, recipient_email, template, locale, payload, dedupe_key)
  values ('EMAIL', inv.email, 'staff_invite', 'ur',
    jsonb_build_object('role', private.role_title(inv.role), 'email', inv.email,
      'link', st.app_url || '/login?lang=ur&email=' || replace(inv.email, '+', '%2B')),
    'staff_invite:' || inv.id::text || ':' || (inv.send_count + 1)::text);
  update public.staff_invites set last_sent_at = now(), send_count = send_count + 1 where id = inv.id;
end $$;
revoke all on function private.send_staff_invite(uuid) from public, anon, authenticated;

create or replace function public.invite_staff(p_email text, p_role public.app_role) returns text
language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(trim(p_email));
  target uuid;
  inv uuid;
begin
  if not private.has_any_role(array['super_admin']::public.app_role[]) then
    raise exception 'SUPER_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('super_admin', 'admin', 'finance') then
    raise exception 'ROLE_NOT_INVITABLE' using errcode = 'check_violation';
  end if;
  insert into public.staff_invites (email, role, invited_by)
  values (em, p_role, (select auth.uid()))
  on conflict (email, role) where accepted_at is null and cancelled_at is null do nothing
  returning id into inv;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'staff_invited', 'staff_invite', em, jsonb_build_object('role', p_role));
  select id into target from public.profiles where email = em;
  if target is not null then
    perform private.apply_staff_invites(target, em);
    return 'granted';
  end if;
  if inv is not null then
    perform private.send_staff_invite(inv);
  end if;
  return 'invited';
end $$;

create function public.resend_staff_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.staff_invites;
begin
  if not private.has_any_role(array['super_admin']::public.app_role[]) then
    raise exception 'SUPER_ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into inv from public.staff_invites where id = p_invite for update;
  if not found or inv.accepted_at is not null or inv.cancelled_at is not null then
    raise exception 'NOT_OPEN' using errcode = 'check_violation';
  end if;
  if inv.send_count >= 5 then
    raise exception 'TOO_MANY_SENDS' using errcode = 'check_violation';
  end if;
  if inv.last_sent_at > now() - interval '10 minutes' then
    raise exception 'SENT_RECENTLY' using errcode = 'check_violation';
  end if;
  perform private.send_staff_invite(inv.id);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'staff_invite_resent', 'staff_invite', inv.email,
    jsonb_build_object('role', inv.role, 'sends', inv.send_count + 1));
end $$;
revoke all on function public.resend_staff_invite(uuid) from public, anon;
grant execute on function public.resend_staff_invite(uuid) to authenticated;
