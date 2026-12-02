-- T-116 (founder feedback): emails carry the Raftaar Express brand.
--
-- Every email already goes through private.render_email, so the layout lives here once:
-- indigo header with the logo, red accent line, white card, a big button for a link that sits
-- on its own line, a boxed 6-digit code, clickable links, and a grey footer with the company
-- contact. Plain-text part and subjects are unchanged. Urdu stays right-to-left. Values are
-- still HTML-escaped. Wording stays editable in email_templates.

create or replace function private.render_email(p_template text, p_locale text, p_payload jsonb,
  out subject text, out text_body text, out html_body text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.email_templates%rowtype;
  kv record;
  html text;
  main text;
  foot text := '';
  rtl boolean;
  base text := coalesce((select app_url from public.email_settings where id), 'https://raftaarexpress.pk');
  btn text;
  pos int;
begin
  select * into t from public.email_templates where template = p_template and locale = p_locale;
  if not found then
    select * into t from public.email_templates where template = p_template and locale = 'en';
  end if;
  if not found then
    raise exception 'EMAIL_TEMPLATE_MISSING: %', p_template using errcode = 'no_data_found';
  end if;
  rtl := t.locale in ('ur', 'ar');
  btn := case when rtl then 'یہاں کھولیں' else 'Open' end;
  subject := t.subject;
  text_body := t.body;
  html := private.html_escape(t.body);
  for kv in select key, value from jsonb_each_text(coalesce(p_payload, '{}'::jsonb)) loop
    subject   := replace(subject, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    text_body := replace(text_body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    html := replace(html, '{{' || kv.key || '}}',
      case when kv.key = 'code'
        then '<span dir="ltr" style="display:inline-block;margin:6px 0;padding:10px 18px;border-radius:10px;'
             || 'background:#F4F1FA;border:1px solid #D9CFF0;color:#2E0970;font-family:Consolas,Menlo,monospace;'
             || 'font-size:26px;font-weight:700;letter-spacing:6px">' || private.html_escape(kv.value) || '</span>'
        else private.html_escape(kv.value) end);
  end loop;
  subject   := regexp_replace(subject, '\{\{[a-z_]+\}\}', '', 'g');
  text_body := regexp_replace(text_body, '\{\{[a-z_]+\}\}', '', 'g');
  html      := regexp_replace(html, '\{\{[a-z_]+\}\}', '', 'g');

  -- Split off the footer the templates end with ("—" on its own line).
  pos := position(E'\n—\n' in html);
  if pos > 0 then
    main := left(html, pos - 1);
    foot := substr(html, pos + 3);
  else
    main := html;
  end if;
  -- A link alone on its line becomes a button; other links become clickable.
  main := regexp_replace(main, '^(https://[^\s<]+)$',
    '<a href="\1" style="display:inline-block;margin:8px 0;padding:12px 22px;border-radius:10px;background:#EC0702;'
    || 'color:#ffffff;text-decoration:none;font-weight:700">' || btn || ' &rarr;</a>', 'gn');
  main := regexp_replace(main, '(^|[\s(:])(https://[^\s<)]+)', '\1<a href="\2" style="color:#2E0970">\2</a>', 'gn');
  foot := regexp_replace(foot, '(^|[\s(:])(https://[^\s<)]+)', '\1<a href="\2" style="color:#6B5B95">\2</a>', 'gn');

  html_body :=
    '<div dir="' || case when rtl then 'rtl' else 'ltr' end || '" style="margin:0;padding:24px 12px;background:#F4F1FA">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;'
    || 'background:#ffffff;border-radius:16px;overflow:hidden;border-collapse:separate">'
    || '<tr><td style="background:#2E0970;padding:18px 24px;text-align:' || case when rtl then 'right' else 'left' end || '">'
    || '<img src="' || base || '/brand/logo-dark.png" width="180" height="45" alt="Raftaar Express" style="display:inline-block;border:0">'
    || '</td></tr>'
    || '<tr><td style="height:4px;background:#EC0702;line-height:4px;font-size:0">&nbsp;</td></tr>'
    || '<tr><td style="padding:24px;font-family:' || case when rtl then '''Noto Nastaliq Urdu'',Tahoma,' else '' end
    || 'Arial,sans-serif;font-size:' || case when rtl then '17px;line-height:2' else '15px;line-height:1.6' end
    || ';color:#1C1530;text-align:' || case when rtl then 'right' else 'left' end || '">'
    || replace(main, E'\n', '<br>')
    || '</td></tr>'
    || '<tr><td style="padding:16px 24px;background:#FAF8FD;border-top:1px solid #EEE8F7;font-family:Arial,sans-serif;'
    || 'font-size:12px;line-height:1.6;color:#6B5B95;text-align:' || case when rtl then 'right' else 'left' end || '">'
    || replace(foot, E'\n', '<br>')
    || case when foot <> '' then '<br>' else '' end
    || 'Raftaar Express · Call / WhatsApp <a href="tel:+923176468573" style="color:#6B5B95" dir="ltr">+92 317 6468573</a>'
    || '</td></tr></table></div>';
end $$;
