-- T-080 follow-up: deliverability of Urdu emails.
--
-- The first live test (30 Nov 2026) put the English OTP email in the inbox and the Urdu
-- one in spam. An email written only in right-to-left script, with no brand line, from a
-- new domain looks unusual to spam filters. Every template now ends with a short
-- bilingual footer naming Raftaar Express and the website, and Urdu subjects start with
-- the brand name in Latin letters. Only wording changes; how and when emails are sent
-- does not.

update public.email_templates
set subject = 'Raftaar Express: ' || subject
where locale = 'ur' and subject not like 'Raftaar Express%';

update public.email_templates
set body = body || E'\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'
where locale = 'ur' and body not like '%raftaarexpress.pk%';

update public.email_templates
set body = body || E'\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'
where locale = 'en' and body not like '%raftaarexpress.pk%';
