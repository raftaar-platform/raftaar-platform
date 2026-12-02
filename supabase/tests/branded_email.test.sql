-- T-116 branded email layout. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare r record;
begin
  select * into r from private.render_email('delivery_otp', 'ur', '{"awb": "REPK0000000018", "code": "482913", "minutes": "10"}');
  assert r.subject like 'Raftaar Express: %REPK0000000018%', 'subject';
  assert r.text_body like '%482913%' and r.html_body like '<div dir="rtl"%' and r.html_body like '%<br>%', 'rtl + code';
  select * into r from private.render_email('delivery_otp', 'xx', '{"awb": "<b>X</b>", "code": "1"}');
  assert r.html_body like '<div dir="ltr"%' and r.html_body like '%&lt;b&gt;X&lt;/b&gt;%' and r.html_body not like '%<b>X</b>%', 'escaped, fallback';
  assert r.html_body like '%/brand/logo-dark.png%' and r.html_body like '%#2E0970%', 'branded';
  select * into r from private.render_email('staff_invite', 'en', '{"role": "Finance", "email": "a@example.test", "link": "https://example.test/login?lang=ur&email=a@example.test"}');
  assert r.html_body like '%<a href="https://example.test/login?lang=ur&amp;email=a@example.test" style="display:inline-block%', 'link on its own line is a button';
  raise exception 'ALL_TESTS_PASSED';
end $$;
