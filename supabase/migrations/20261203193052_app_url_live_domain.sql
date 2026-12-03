-- Live domain (4 Dec 2026): email links point to https://raftaarexpress.pk. Applied to the live
-- database directly on 4 Dec; this file keeps fresh databases the same.
alter table public.email_settings alter column app_url set default 'https://raftaarexpress.pk';
update public.email_settings set app_url = 'https://raftaarexpress.pk'
where app_url = 'https://raftaar-web.yousuf-003.workers.dev';
