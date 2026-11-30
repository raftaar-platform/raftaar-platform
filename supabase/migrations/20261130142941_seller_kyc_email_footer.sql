-- T-052 fix: the admin reminder emails get the standard footer, like every other template.
update public.email_templates set body =
 E'{{count}} seller applications have waited more than 24 hours for review. Please open the admin review queue.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.',
 updated_at = now()
where template = 'kyc_queue_overdue' and locale = 'en';

update public.email_templates set body =
 E'{{count}} سیلر درخواستیں 24 گھنٹے سے زیادہ سے جائزے کی منتظر ہیں۔ براہِ کرم ایڈمن کی جائزہ فہرست کھولیں۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.',
 updated_at = now()
where template = 'kyc_queue_overdue' and locale = 'ur';
