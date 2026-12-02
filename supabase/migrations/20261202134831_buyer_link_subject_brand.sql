-- T-056 follow-up: Urdu subjects start with the brand in Latin letters (deliverability rule, T-080).
update public.email_templates
set subject = 'Raftaar Express: ' || subject, updated_at = now()
where template in ('buyer_confirm', 'buyer_cancelled') and locale = 'ur' and subject not like 'Raftaar Express: %';
