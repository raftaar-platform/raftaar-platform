-- T-080 follow-up: bilingual footer for deliverability. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  n int; r record;
begin
  select count(*) into n from public.email_templates where body not like '%https://raftaarexpress.pk%';
  assert n = 0, 'every template ends with the website line';

  select count(*) into n from public.email_templates where locale = 'ur' and subject not like 'Raftaar Express: %';
  assert n = 0, 'every Urdu subject starts with the brand in Latin letters';

  select count(*) into n from public.email_templates where locale = 'ur' and body not like '%This is an automated message%';
  assert n = 0, 'Urdu emails carry a short English line';

  select count(*) into n from public.email_templates where length(subject) > 150 or length(body) > 4000;
  assert n = 0, 'still within the length limits';

  select count(*) into n from public.email_templates where body like '%raftaarexpress.pk%raftaarexpress.pk%raftaarexpress.pk%';
  assert n = 0, 'footer added once, not repeated';

  select * into r from private.render_email('delivery_otp', 'ur', '{"awb": "REPK0000000018", "code": "482913", "minutes": "10"}');
  assert r.subject like 'Raftaar Express: %REPK0000000018%', 'rendered Urdu subject keeps the parcel number';
  assert r.text_body like '%482913%' and r.html_body like '<div dir="rtl"%', 'code still shown, still right-to-left';

  raise exception 'ALL_TESTS_PASSED';
end $$;
