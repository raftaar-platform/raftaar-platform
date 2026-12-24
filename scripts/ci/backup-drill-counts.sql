-- T-028 restore drill: what must survive a backup. Output: "<name> <number>" per line.
-- Run on production just before the dump and on the restored copy; see backup-drill-compare.py.
select 'auth.users', count(*) from auth.users
union all select 'profiles', count(*) from public.profiles
union all select 'sellers', count(*) from public.sellers
union all select 'riders', count(*) from public.riders
union all select 'parcels', count(*) from public.parcels
union all select 'parcel_events', count(*) from public.parcel_events
union all select 'journals', count(*) from public.journals
union all select 'ledger_entries', count(*) from public.ledger_entries
union all select 'audit_log', count(*) from public.audit_log
union all select 'unbalanced_journals', count(*) from (
  select journal_id from public.ledger_entries group by journal_id having sum(amount_minor) <> 0) u;
